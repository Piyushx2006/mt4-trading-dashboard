"""Snapshot ingestion, state diffing, duplicate prevention, and live event generation."""

from __future__ import annotations

import asyncio
import time
from typing import Any, Dict, Set, Tuple

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from .analytics import (
    build_dashboard_bundle,
    classify_ea_label,
    compute_risk_alerts,
    get_or_create_settings,
    mask_account_number,
)
from .config import settings
from .models import (
    AccountState,
    ActivityEvent,
    ClosedTrade,
    EquitySnapshot,
    NotificationRecord,
    OpenPosition,
)
from .schemas import BridgeSnapshotPayload
from .ws import ws_manager

_ingest_lock = asyncio.Lock()
_active_alert_state: Dict[str, Set[str]] = {}
_last_snapshot_ts: Dict[str, Tuple[int, float, float, int]] = {}


def _make_account_key(account_number: str, server: str) -> str:
    srv = (server or "MT4").strip().replace(" ", "_")
    return f"{account_number.strip()}@{srv}"


async def ingest_snapshot(
    db: AsyncSession,
    payload: BridgeSnapshotPayload,
    transport_source: str = "http",
) -> Dict[str, Any]:
    """Ingest a structured MT4 snapshot atomically, diff changes, and broadcast over WS."""
    async with _ingest_lock:
        now_ts = int(time.time())
        acc_in = payload.account
        term_in = payload.terminal
        account_key = _make_account_key(acc_in.account_number, acc_in.server)
        cfg = await get_or_create_settings(db)

        res = await db.execute(select(AccountState).where(AccountState.account_key == account_key))
        account = res.scalar_one_or_none()
        is_first_account_sync = account is None

        if account is None:
            account = AccountState(
                account_key=account_key,
                account_masked=mask_account_number(acc_in.account_number),
                balance=acc_in.balance,
                equity=acc_in.equity,
                peak_equity=max(acc_in.equity, acc_in.balance, 0.0),
                peak_balance=max(acc_in.balance, 0.0),
                current_drawdown_pct=0.0,
                current_drawdown_abs=0.0,
                max_drawdown_pct=0.0,
                max_drawdown_abs=0.0,
                transport_mode="none",
                bridge_connected=False,
                terminal_connected=False,
                ea_status="Running" if term_in.experts_enabled else "Unknown",
            )
            db.add(account)

        was_bridge_connected = bool(account.bridge_connected)

        # Update account metadata (account number masked)
        account.account_masked = mask_account_number(acc_in.account_number)
        account.account_name = acc_in.account_name
        account.broker = acc_in.broker
        account.server = acc_in.server
        account.currency = acc_in.currency or "USD"
        account.leverage = acc_in.leverage
        account.is_demo = acc_in.is_demo
        account.trade_allowed = acc_in.trade_allowed
        account.terminal_connected = acc_in.connected
        account.bridge_connected = True
        account.transport_mode = (
            "both"
            if (account.transport_mode or "none") not in ("none", transport_source)
            else transport_source
        )

        # Detect unexpected significant balance change without closed trades
        prev_balance = float(account.balance or 0.0)

        account.balance = acc_in.balance
        account.equity = acc_in.equity
        account.floating_pnl = acc_in.floating_pnl
        account.margin = acc_in.margin
        account.free_margin = acc_in.free_margin
        account.margin_level = acc_in.margin_level
        account.credit = acc_in.credit
        account.pending_orders = acc_in.pending_orders

        # Peak equity & drawdown calculation (decline from historical peak equity)
        if acc_in.equity > (account.peak_equity or 0.0):
            account.peak_equity = acc_in.equity
        if acc_in.balance > (account.peak_balance or 0.0):
            account.peak_balance = acc_in.balance

        if (account.peak_equity or 0.0) > 0:
            dd_abs = max(0.0, account.peak_equity - acc_in.equity)
            dd_pct = (dd_abs / account.peak_equity) * 100.0
        else:
            dd_abs = 0.0
            dd_pct = 0.0

        account.current_drawdown_abs = round(dd_abs, 2)
        account.current_drawdown_pct = round(dd_pct, 2)
        if dd_pct > (account.max_drawdown_pct or 0.0):
            account.max_drawdown_pct = round(dd_pct, 2)
        if dd_abs > (account.max_drawdown_abs or 0.0):
            account.max_drawdown_abs = round(dd_abs, 2)

        account.chart_symbol = term_in.chart_symbol
        account.chart_period = term_in.chart_period
        account.terminal_build = term_in.terminal_build
        # MQL4 TERMINAL_PING_LAST is in microseconds; convert to milliseconds
        account.ping_ms = int(round(term_in.ping_ms / 1000)) if term_in.ping_ms > 2000 else term_in.ping_ms
        account.experts_enabled = term_in.experts_enabled
        account.monitored_ea = term_in.monitored_ea or "GOLD_MT4"
        account.magic_a = term_in.magic_a
        account.magic_b = term_in.magic_b
        account.last_sync_utc = now_ts
        account.server_time = payload.server_time or now_ts
        account.last_seq = payload.seq

        # Infer EA status from terminal state unless MT4 log watcher explicitly marked Stopped
        if account.ea_status != "Stopped":
            account.ea_status = "Running" if (term_in.experts_enabled and acc_in.connected) else "Unknown"

        # 1. Reconnect notification
        if not is_first_account_sync and not was_bridge_connected:
            db.add(ActivityEvent(
                account_key=account_key,
                event_type="connection_restored",
                severity="success",
                timestamp=now_ts,
                message=f"MT4 connection restored on {account.account_masked} ({account.server}).",
                source="bridge",
            ))
            if cfg.notify_connection:
                db.add(NotificationRecord(
                    account_key=account_key,
                    category="connection",
                    severity="success",
                    title="MT4 Reconnected",
                    message=f"Live telemetry resumed for {account.broker} {account.account_masked}.",
                    timestamp=now_ts,
                ))

        # 2. Record bridge lifecycle events (deduplicated)
        for ev in payload.bridge_events:
            dedup_key = f"bridge:{account_key}:{ev.event_type}:{ev.timestamp}:{ev.message[:48]}"
            existing_ev = await db.execute(
                select(ActivityEvent.id).where(ActivityEvent.dedup_key == dedup_key)
            )
            if existing_ev.scalar_one_or_none() is None:
                sev = "warning" if "lost" in ev.event_type or "deinit" in ev.event_type else "info"
                if "restored" in ev.event_type or "initialized" in ev.event_type:
                    sev = "success"
                db.add(ActivityEvent(
                    account_key=account_key,
                    event_type=ev.event_type,
                    severity=sev,
                    timestamp=ev.timestamp or now_ts,
                    message=ev.message,
                    source="bridge",
                    dedup_key=dedup_key,
                ))

        # 3. Sync closed trades with strict duplicate prevention
        closed_by_ticket: Dict[int, ClosedTrade] = {}
        new_closed_count = 0
        if payload.closed_trades is not None:
            existing_closed_res = await db.execute(
                select(ClosedTrade).where(ClosedTrade.account_key == account_key)
            )
            existing_closed_map = {t.ticket: t for t in existing_closed_res.scalars().all()}

            for ct in payload.closed_trades:
                ea_label = classify_ea_label(ct.magic, ct.comment, term_in.magic_a, term_in.magic_b, account.monitored_ea)
                net_pnl = round(ct.profit + ct.swap + ct.commission, 2)
                is_partial = ("from #" in ct.comment.lower()) or ("to #" in ct.comment.lower())
                dur = max(0, ct.close_time - ct.open_time)

                existing_t = existing_closed_map.get(ct.ticket)
                if existing_t is None:
                    row = ClosedTrade(
                        account_key=account_key,
                        ticket=ct.ticket,
                        symbol=ct.symbol,
                        order_type=ct.order_type.upper(),
                        lots=ct.lots,
                        open_price=ct.open_price,
                        close_price=ct.close_price,
                        sl=ct.sl,
                        tp=ct.tp,
                        profit=ct.profit,
                        swap=ct.swap,
                        commission=ct.commission,
                        net_profit=net_pnl,
                        open_time=ct.open_time,
                        close_time=ct.close_time,
                        duration_sec=dur,
                        magic=ct.magic,
                        ea_label=ea_label,
                        comment=ct.comment,
                        digits=ct.digits,
                        is_partial=is_partial,
                    )
                    db.add(row)
                    existing_closed_map[ct.ticket] = row
                    new_closed_count += 1
                else:
                    # Keep financial fields accurate if broker updated swap/commission
                    existing_t.close_price = ct.close_price
                    existing_t.profit = ct.profit
                    existing_t.swap = ct.swap
                    existing_t.commission = ct.commission
                    existing_t.net_profit = net_pnl
                    existing_t.ea_label = ea_label
            closed_by_ticket = existing_closed_map

        # 4. Diff open positions (add new, update live P&L, detect SL/TP edits, remove closed)
        prev_pos_res = await db.execute(
            select(OpenPosition).where(OpenPosition.account_key == account_key)
        )
        prev_pos_map = {p.ticket: p for p in prev_pos_res.scalars().all()}
        incoming_tickets = {p.ticket for p in payload.open_positions}

        # Newly opened & modified positions
        for p_in in payload.open_positions:
            ea_label = classify_ea_label(p_in.magic, p_in.comment, term_in.magic_a, term_in.magic_b, account.monitored_ea)
            net_pnl = round(p_in.profit + p_in.swap + p_in.commission, 2)
            prev_p = prev_pos_map.get(p_in.ticket)

            if prev_p is None:
                db.add(OpenPosition(
                    account_key=account_key,
                    ticket=p_in.ticket,
                    symbol=p_in.symbol,
                    order_type=p_in.order_type.upper(),
                    lots=p_in.lots,
                    open_price=p_in.open_price,
                    current_price=p_in.current_price,
                    sl=p_in.sl,
                    tp=p_in.tp,
                    profit=p_in.profit,
                    swap=p_in.swap,
                    commission=p_in.commission,
                    net_profit=net_pnl,
                    open_time=p_in.open_time,
                    magic=p_in.magic,
                    ea_label=ea_label,
                    comment=p_in.comment,
                    digits=p_in.digits,
                    contract_size=p_in.contract_size,
                    tick_value=p_in.tick_value,
                    tick_size=p_in.tick_size,
                ))

                # Only emit real-time open notifications after initial baseline or if opened recently
                if not is_first_account_sync or (now_ts - p_in.open_time <= 30):
                    ev_type = "buy_executed" if p_in.order_type.upper() == "BUY" else "sell_executed"
                    db.add(ActivityEvent(
                        account_key=account_key,
                        event_type=ev_type,
                        severity="info",
                        timestamp=now_ts,
                        symbol=p_in.symbol,
                        ticket=p_in.ticket,
                        magic=p_in.magic,
                        order_type=p_in.order_type.upper(),
                        lots=p_in.lots,
                        price=p_in.open_price,
                        message=f"New {p_in.order_type.upper()} position opened: {p_in.symbol} ({p_in.lots:.2f} lots) @ {p_in.open_price} [#{p_in.ticket}]",
                        source="diff",
                    ))
                    if cfg.notify_trade_open and not is_first_account_sync:
                        db.add(NotificationRecord(
                            account_key=account_key,
                            category="trade_open",
                            severity="info",
                            title=f"New {p_in.order_type.upper()} Opened: {p_in.symbol}",
                            message=f"Ticket #{p_in.ticket} | {p_in.lots:.2f} lots @ {p_in.open_price} ({ea_label})",
                            timestamp=now_ts,
                        ))
            else:
                # Detect SL / TP modification
                if abs(prev_p.sl - p_in.sl) > 1e-7:
                    db.add(ActivityEvent(
                        account_key=account_key,
                        event_type="sl_modified",
                        severity="info",
                        timestamp=now_ts,
                        symbol=p_in.symbol,
                        ticket=p_in.ticket,
                        magic=p_in.magic,
                        order_type=p_in.order_type.upper(),
                        price=p_in.sl,
                        message=f"Stop Loss modified on #{p_in.ticket} ({p_in.symbol}): {prev_p.sl} -> {p_in.sl}",
                        source="diff",
                    ))
                if abs(prev_p.tp - p_in.tp) > 1e-7:
                    db.add(ActivityEvent(
                        account_key=account_key,
                        event_type="tp_modified",
                        severity="info",
                        timestamp=now_ts,
                        symbol=p_in.symbol,
                        ticket=p_in.ticket,
                        magic=p_in.magic,
                        order_type=p_in.order_type.upper(),
                        price=p_in.tp,
                        message=f"Take Profit modified on #{p_in.ticket} ({p_in.symbol}): {prev_p.tp} -> {p_in.tp}",
                        source="diff",
                    ))

                prev_p.current_price = p_in.current_price
                prev_p.sl = p_in.sl
                prev_p.tp = p_in.tp
                prev_p.profit = p_in.profit
                prev_p.swap = p_in.swap
                prev_p.commission = p_in.commission
                prev_p.net_profit = net_pnl
                prev_p.lots = p_in.lots
                prev_p.ea_label = ea_label

        # Removed / closed positions
        closed_tickets_now = set(prev_pos_map.keys()) - incoming_tickets
        if closed_tickets_now:
            for c_ticket in closed_tickets_now:
                old_p = prev_pos_map[c_ticket]
                c_rec = closed_by_ticket.get(c_ticket)
                if c_rec is None:
                    c_res = await db.execute(
                        select(ClosedTrade).where(
                            ClosedTrade.account_key == account_key,
                            ClosedTrade.ticket == c_ticket,
                        )
                    )
                    c_rec = c_res.scalar_one_or_none()
                final_pnl = c_rec.net_profit if c_rec else old_p.net_profit
                sev = "success" if final_pnl >= 0 else "warning"
                sign = "+" if final_pnl >= 0 else ""
                db.add(ActivityEvent(
                    account_key=account_key,
                    event_type="trade_closed",
                    severity=sev,
                    timestamp=now_ts,
                    symbol=old_p.symbol,
                    ticket=c_ticket,
                    magic=old_p.magic,
                    order_type=old_p.order_type,
                    lots=old_p.lots,
                    price=c_rec.close_price if c_rec else old_p.current_price,
                    net_profit=final_pnl,
                    message=f"Position closed: {old_p.symbol} #{c_ticket} ({sign}{final_pnl:.2f} {account.currency})",
                    source="diff",
                ))
                if cfg.notify_trade_close:
                    db.add(NotificationRecord(
                        account_key=account_key,
                        category="trade_close",
                        severity=sev,
                        title=f"Trade Closed: {old_p.symbol}",
                        message=f"Ticket #{c_ticket} ({old_p.order_type} {old_p.lots:.2f}) closed with {sign}{final_pnl:.2f} {account.currency}",
                        timestamp=now_ts,
                    ))

            await db.execute(
                delete(OpenPosition).where(
                    OpenPosition.account_key == account_key,
                    OpenPosition.ticket.in_(list(closed_tickets_now)),
                )
            )

        # Detect unexpected balance change (e.g. deposit/withdrawal) if no closed trade matches
        if not is_first_account_sync and abs(acc_in.balance - prev_balance) > 0.01 and not closed_tickets_now and new_closed_count == 0:
            delta = acc_in.balance - prev_balance
            db.add(NotificationRecord(
                account_key=account_key,
                category="account",
                severity="warning",
                title="Unexpected Balance Change",
                message=f"Balance changed by {delta:+.2f} {account.currency} ({prev_balance:.2f} -> {acc_in.balance:.2f}) without a closed trade.",
                timestamp=now_ts,
            ))

        # 5. Record throttled historical EquitySnapshot for curves
        last_snap = _last_snapshot_ts.get(account_key)
        open_cnt = len(payload.open_positions)
        should_snap = (
            last_snap is None
            or (now_ts - last_snap[0]) >= settings.snapshot_interval_sec
            or abs(acc_in.equity - last_snap[1]) >= 0.50
            or abs(acc_in.balance - last_snap[2]) >= 0.01
            or open_cnt != last_snap[3]
        )
        if should_snap:
            db.add(EquitySnapshot(
                account_key=account_key,
                timestamp=now_ts,
                balance=acc_in.balance,
                equity=acc_in.equity,
                floating_pnl=acc_in.floating_pnl,
                drawdown_pct=account.current_drawdown_pct,
                drawdown_abs=account.current_drawdown_abs,
                margin=acc_in.margin,
                free_margin=acc_in.free_margin,
                open_positions_count=open_cnt,
            ))
            _last_snapshot_ts[account_key] = (now_ts, acc_in.equity, acc_in.balance, open_cnt)

        await db.flush()

        # 6. Risk threshold notifications (debounced per alert state)
        if cfg.notify_risk_alerts:
            # Compute today's realized P&L quickly
            from .analytics import _utc_day_start

            day_start = _utc_day_start(now_ts)
            day_closed_res = await db.execute(
                select(ClosedTrade).where(
                    ClosedTrade.account_key == account_key,
                    ClosedTrade.close_time >= day_start,
                )
            )
            today_realized = sum(t.net_profit for t in day_closed_res.scalars().all())
            cur_pos_res = await db.execute(
                select(OpenPosition).where(OpenPosition.account_key == account_key)
            )
            cur_positions = list(cur_pos_res.scalars().all())
            alerts = compute_risk_alerts(account, cur_positions, today_realized, cfg)
            cur_alert_ids = {a["id"] for a in alerts if a["id"] != "mt4_disconnected"}
            prev_alert_ids = _active_alert_state.get(account_key, set())
            newly_triggered = cur_alert_ids - prev_alert_ids
            for a in alerts:
                if a["id"] in newly_triggered:
                    db.add(NotificationRecord(
                        account_key=account_key,
                        category="risk",
                        severity=a["severity"],
                        title=a["title"],
                        message=a["detail"],
                        timestamp=now_ts,
                    ))
            _active_alert_state[account_key] = cur_alert_ids

        await db.commit()

        bundle = await build_dashboard_bundle(db)

    await ws_manager.broadcast({"type": "state_update", "data": bundle})
    return {"status": "ok", "account_key": account_key, "open_positions": len(payload.open_positions)}
