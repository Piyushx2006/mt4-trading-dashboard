"""Real-time analytics, P&L, risk, symbol, and EA computations from actual MT4 records."""

from __future__ import annotations

import json
import time
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from .models import (
    AccountState,
    ActivityEvent,
    ClosedTrade,
    DashboardSettings,
    EquitySnapshot,
    NotificationRecord,
    OpenPosition,
)


def classify_ea_label(magic: int, comment: str, magic_a: int = 7799, magic_b: int = 9977, ea_name: str = "GOLD_MT4") -> str:
    """Identify the EA / engine / manual origin purely from MT4 order metadata."""
    if magic == magic_a:
        return f"{ea_name} (Engine A)"
    if magic == magic_b:
        return f"{ea_name} (Engine B)"
    if magic == 0:
        return "Manual / No Magic"
    return f"EA Magic #{magic}"


def mask_account_number(raw: str) -> str:
    """Mask account number so sensitive digits are never exposed."""
    digits = "".join(ch for ch in str(raw) if ch.isalnum())
    if not digits:
        return "#****"
    if len(digits) <= 4:
        return f"#****{digits}"
    return f"#****{digits[-4:]}"


def _utc_day_start(ts: Optional[int] = None) -> int:
    dt = datetime.fromtimestamp(ts or time.time(), tz=timezone.utc)
    start = dt.replace(hour=0, minute=0, second=0, microsecond=0)
    return int(start.timestamp())


def _utc_week_start(ts: Optional[int] = None) -> int:
    dt = datetime.fromtimestamp(ts or time.time(), tz=timezone.utc)
    start = (dt - timedelta(days=dt.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)
    return int(start.timestamp())


def _utc_month_start(ts: Optional[int] = None) -> int:
    dt = datetime.fromtimestamp(ts or time.time(), tz=timezone.utc)
    start = dt.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    return int(start.timestamp())


async def get_or_create_settings(db: AsyncSession) -> DashboardSettings:
    res = await db.execute(select(DashboardSettings).where(DashboardSettings.id == 1))
    cfg = res.scalar_one_or_none()
    if cfg is None:
        cfg = DashboardSettings(id=1)
        db.add(cfg)
        await db.commit()
        await db.refresh(cfg)
    return cfg


def serialize_settings(cfg: DashboardSettings) -> Dict[str, Any]:
    return {
        "daily_profit_target": cfg.daily_profit_target,
        "daily_loss_limit": cfg.daily_loss_limit,
        "max_drawdown_pct": cfg.max_drawdown_pct,
        "risk_per_trade_pct": cfg.risk_per_trade_pct,
        "max_open_positions_warn": cfg.max_open_positions_warn,
        "floating_loss_warn": cfg.floating_loss_warn,
        "refresh_interval_ms": cfg.refresh_interval_ms,
        "display_currency": cfg.display_currency,
        "monitored_symbols": json.loads(cfg.monitored_symbols_json or "[]"),
        "magic_filter": json.loads(cfg.magic_filter_json or "[]"),
        "notify_trade_open": cfg.notify_trade_open,
        "notify_trade_close": cfg.notify_trade_close,
        "notify_risk_alerts": cfg.notify_risk_alerts,
        "notify_connection": cfg.notify_connection,
        "notify_browser": cfg.notify_browser,
    }


def _apply_magic_and_symbol_filter(
    trades: List[Any],
    monitored_symbols: List[str],
    magic_filter: List[int],
) -> List[Any]:
    out = trades
    if monitored_symbols:
        allowed = {s.upper() for s in monitored_symbols}
        out = [t for t in out if t.symbol.upper() in allowed]
    if magic_filter:
        allowed_m = set(magic_filter)
        out = [t for t in out if t.magic in allowed_m]
    return out


def compute_trade_stats(trades: List[ClosedTrade], initial_balance_approx: float = 0.0) -> Dict[str, Any]:
    """Compute institutional performance metrics strictly from real ClosedTrade records."""
    total_trades = len(trades)
    if total_trades == 0:
        return {
            "total_trades": 0,
            "winning_trades": 0,
            "losing_trades": 0,
            "breakeven_trades": 0,
            "win_rate": 0.0,
            "loss_rate": 0.0,
            "profit_factor": 0.0,
            "total_profit": 0.0,
            "total_loss": 0.0,
            "net_realized_pnl": 0.0,
            "avg_winning_trade": 0.0,
            "avg_losing_trade": 0.0,
            "risk_reward_ratio": 0.0,
            "largest_win": 0.0,
            "largest_loss": 0.0,
            "avg_duration_sec": 0,
            "best_trading_day": None,
            "worst_trading_day": None,
            "consecutive_wins": 0,
            "consecutive_losses": 0,
            "current_streak_type": "none",
            "current_streak_count": 0,
            "max_closed_drawdown_abs": 0.0,
            "recovery_factor": 0.0,
        }

    wins = [t for t in trades if t.net_profit > 0]
    losses = [t for t in trades if t.net_profit < 0]
    breakeven = [t for t in trades if t.net_profit == 0]

    gross_profit = sum(t.net_profit for t in wins)
    gross_loss = abs(sum(t.net_profit for t in losses))
    net_realized = sum(t.net_profit for t in trades)

    win_rate = (len(wins) / total_trades) * 100.0 if total_trades else 0.0
    loss_rate = (len(losses) / total_trades) * 100.0 if total_trades else 0.0
    profit_factor = (gross_profit / gross_loss) if gross_loss > 0 else (gross_profit if gross_profit > 0 else 0.0)

    avg_win = (gross_profit / len(wins)) if wins else 0.0
    avg_loss = (gross_loss / len(losses)) if losses else 0.0
    rr_ratio = (avg_win / avg_loss) if avg_loss > 0 else 0.0

    largest_win = max((t.net_profit for t in wins), default=0.0)
    largest_loss = min((t.net_profit for t in losses), default=0.0)
    avg_duration = int(sum(max(0, t.duration_sec) for t in trades) / total_trades)

    # Order chronologically by close_time for streaks and closed-trade drawdown
    ordered = sorted(trades, key=lambda x: (x.close_time, x.ticket))
    max_consec_wins = 0
    max_consec_losses = 0
    cur_wins = 0
    cur_losses = 0

    daily_map: Dict[str, float] = defaultdict(float)
    cum_pnl = initial_balance_approx
    peak_cum = cum_pnl
    max_closed_dd = 0.0

    for t in ordered:
        if t.net_profit > 0:
            cur_wins += 1
            cur_losses = 0
            max_consec_wins = max(max_consec_wins, cur_wins)
        elif t.net_profit < 0:
            cur_losses += 1
            cur_wins = 0
            max_consec_losses = max(max_consec_losses, cur_losses)
        else:
            cur_wins = 0
            cur_losses = 0

        day_key = datetime.fromtimestamp(t.close_time, tz=timezone.utc).strftime("%Y-%m-%d")
        daily_map[day_key] += t.net_profit

        cum_pnl += t.net_profit
        if cum_pnl > peak_cum:
            peak_cum = cum_pnl
        dd = peak_cum - cum_pnl
        if dd > max_closed_dd:
            max_closed_dd = dd

    current_streak_type = "win" if cur_wins > 0 else ("loss" if cur_losses > 0 else "none")
    current_streak_count = cur_wins if cur_wins > 0 else cur_losses

    best_day = None
    worst_day = None
    if daily_map:
        b_k = max(daily_map, key=lambda k: daily_map[k])
        w_k = min(daily_map, key=lambda k: daily_map[k])
        best_day = {"date": b_k, "pnl": round(daily_map[b_k], 2)}
        worst_day = {"date": w_k, "pnl": round(daily_map[w_k], 2)}

    recovery_factor = (net_realized / max_closed_dd) if max_closed_dd > 0 else 0.0

    return {
        "total_trades": total_trades,
        "winning_trades": len(wins),
        "losing_trades": len(losses),
        "breakeven_trades": len(breakeven),
        "win_rate": round(win_rate, 2),
        "loss_rate": round(loss_rate, 2),
        "profit_factor": round(profit_factor, 2),
        "total_profit": round(gross_profit, 2),
        "total_loss": round(-gross_loss if gross_loss > 0 else 0.0, 2),
        "net_realized_pnl": round(net_realized, 2),
        "avg_winning_trade": round(avg_win, 2),
        "avg_losing_trade": round(-avg_loss if avg_loss > 0 else 0.0, 2),
        "risk_reward_ratio": round(rr_ratio, 2),
        "largest_win": round(largest_win, 2),
        "largest_loss": round(largest_loss, 2),
        "avg_duration_sec": avg_duration,
        "best_trading_day": best_day,
        "worst_trading_day": worst_day,
        "consecutive_wins": max_consec_wins,
        "consecutive_losses": max_consec_losses,
        "current_streak_type": current_streak_type,
        "current_streak_count": current_streak_count,
        "max_closed_drawdown_abs": round(max_closed_dd, 2),
        "recovery_factor": round(recovery_factor, 2),
    }


def serialize_position(pos: OpenPosition, now_ts: int) -> Dict[str, Any]:
    return {
        "ticket": pos.ticket,
        "symbol": pos.symbol,
        "order_type": pos.order_type,
        "lots": pos.lots,
        "open_price": pos.open_price,
        "current_price": pos.current_price,
        "sl": pos.sl,
        "tp": pos.tp,
        "profit": round(pos.profit, 2),
        "swap": round(pos.swap, 2),
        "commission": round(pos.commission, 2),
        "net_profit": round(pos.net_profit, 2),
        "open_time": pos.open_time,
        "duration_sec": max(0, now_ts - pos.open_time),
        "magic": pos.magic,
        "ea_label": pos.ea_label,
        "comment": pos.comment,
        "digits": pos.digits,
        "contract_size": pos.contract_size,
        "tick_value": pos.tick_value,
        "tick_size": pos.tick_size,
    }


def serialize_closed_trade(t: ClosedTrade) -> Dict[str, Any]:
    return {
        "ticket": t.ticket,
        "symbol": t.symbol,
        "order_type": t.order_type,
        "lots": t.lots,
        "open_price": t.open_price,
        "close_price": t.close_price,
        "sl": t.sl,
        "tp": t.tp,
        "profit": round(t.profit, 2),
        "swap": round(t.swap, 2),
        "commission": round(t.commission, 2),
        "net_profit": round(t.net_profit, 2),
        "open_time": t.open_time,
        "close_time": t.close_time,
        "duration_sec": t.duration_sec,
        "magic": t.magic,
        "ea_label": t.ea_label,
        "comment": t.comment,
        "digits": t.digits,
        "is_partial": t.is_partial,
    }


def compute_risk_alerts(
    account: Optional[AccountState],
    positions: List[OpenPosition],
    today_realized: float,
    cfg: DashboardSettings,
) -> List[Dict[str, Any]]:
    """Compute monitoring-only risk warning indicators from real state and thresholds."""
    alerts: List[Dict[str, Any]] = []
    if account is None or not account.bridge_connected:
        alerts.append({
            "id": "mt4_disconnected",
            "severity": "critical",
            "title": "MT4 Connection Interrupted",
            "detail": "No active heartbeat from MT4 Companion Bridge. Live telemetry paused.",
        })
        if account is None:
            return alerts

    today_total = today_realized + account.floating_pnl
    if cfg.daily_loss_limit > 0:
        loss_used = max(0.0, -today_total)
        ratio = loss_used / cfg.daily_loss_limit
        if ratio >= 1.0:
            alerts.append({
                "id": "daily_loss_breached",
                "severity": "critical",
                "title": "Daily Loss Limit Reached",
                "detail": f"Today's loss ({loss_used:.2f} {account.currency}) reached limit ({cfg.daily_loss_limit:.2f}).",
            })
        elif ratio >= 0.75:
            alerts.append({
                "id": "daily_loss_approaching",
                "severity": "warning",
                "title": "Daily Loss Limit Approaching",
                "detail": f"At {ratio * 100:.0f}% of configured daily loss limit ({loss_used:.2f} / {cfg.daily_loss_limit:.2f}).",
            })

    if cfg.daily_profit_target > 0 and today_total >= cfg.daily_profit_target:
        alerts.append({
            "id": "daily_profit_reached",
            "severity": "success",
            "title": "Daily Profit Target Reached",
            "detail": f"Today's P&L (+{today_total:.2f} {account.currency}) reached target ({cfg.daily_profit_target:.2f}).",
        })

    if cfg.max_drawdown_pct > 0:
        dd_ratio = account.current_drawdown_pct / cfg.max_drawdown_pct
        if dd_ratio >= 1.0:
            alerts.append({
                "id": "max_dd_breached",
                "severity": "critical",
                "title": "Maximum Drawdown Limit Reached",
                "detail": f"Current drawdown {account.current_drawdown_pct:.2f}% >= {cfg.max_drawdown_pct:.2f}%.",
            })
        elif dd_ratio >= 0.75:
            alerts.append({
                "id": "max_dd_approaching",
                "severity": "warning",
                "title": "Maximum Drawdown Approaching",
                "detail": f"Current drawdown {account.current_drawdown_pct:.2f}% ({dd_ratio * 100:.0f}% of threshold).",
            })

    if cfg.max_open_positions_warn > 0 and len(positions) >= cfg.max_open_positions_warn:
        alerts.append({
            "id": "high_open_positions",
            "severity": "warning",
            "title": "Multiple Open Positions Active",
            "detail": f"{len(positions)} positions currently open (threshold: {cfg.max_open_positions_warn}).",
        })

    if cfg.floating_loss_warn > 0 and account.floating_pnl <= -cfg.floating_loss_warn:
        alerts.append({
            "id": "high_floating_loss",
            "severity": "warning",
            "title": "High Floating Loss",
            "detail": f"Unrealized loss {account.floating_pnl:.2f} {account.currency} exceeds -{cfg.floating_loss_warn:.2f}.",
        })

    return alerts


async def build_dashboard_bundle(db: AsyncSession) -> Dict[str, Any]:
    """Assemble the complete real-time state bundle for REST and WebSocket delivery."""
    now_ts = int(time.time())
    cfg = await get_or_create_settings(db)
    cfg_dict = serialize_settings(cfg)
    monitored_symbols = cfg_dict["monitored_symbols"]
    magic_filter = cfg_dict["magic_filter"]

    acc_res = await db.execute(select(AccountState).order_by(desc(AccountState.last_sync_utc)).limit(1))
    account = acc_res.scalar_one_or_none()

    if account is None:
        return {
            "connected": False,
            "account": None,
            "overview": {
                "balance": 0.0,
                "equity": 0.0,
                "floating_pnl": 0.0,
                "today_realized_pnl": 0.0,
                "today_total_pnl": 0.0,
                "total_profit": 0.0,
                "total_loss": 0.0,
                "current_drawdown_pct": 0.0,
                "current_drawdown_abs": 0.0,
                "max_drawdown_pct": 0.0,
                "max_drawdown_abs": 0.0,
                "free_margin": 0.0,
                "used_margin": 0.0,
                "margin_level": 0.0,
                "open_positions_count": 0,
                "total_trades": 0,
            },
            "pnl_summary": {
                "floating_pnl": 0.0,
                "realized_pnl": 0.0,
                "daily_pnl": 0.0,
                "weekly_pnl": 0.0,
                "monthly_pnl": 0.0,
                "overall_pnl": 0.0,
                "daily_return_pct": 0.0,
                "overall_return_pct": 0.0,
            },
            "open_positions": [],
            "recent_trades": [],
            "analytics": compute_trade_stats([]),
            "equity_curve": [],
            "ea_monitor": {
                "ea_status": "Unknown",
                "ea_name": "GOLD_MT4",
                "connection_status": "Disconnected",
                "connected_account": None,
                "chart_symbol": "",
                "magic_numbers": [7799, 9977],
                "last_activity_ts": None,
                "last_trade_opened": None,
                "last_trade_closed": None,
                "last_order_modified": None,
                "ea_open_positions": 0,
                "ea_daily_pnl": 0.0,
                "ea_total_pnl": 0.0,
                "internal_strategy_note": "Not exposed by EA",
            },
            "activity_feed": [],
            "symbols": [],
            "risk": {
                "daily_profit_target": cfg.daily_profit_target,
                "daily_loss_limit": cfg.daily_loss_limit,
                "max_account_drawdown_pct": cfg.max_drawdown_pct,
                "current_drawdown_pct": 0.0,
                "risk_per_trade_pct": cfg.risk_per_trade_pct,
                "total_open_exposure": 0.0,
                "total_open_lots": 0.0,
                "consecutive_wins": 0,
                "consecutive_losses": 0,
                "largest_win": 0.0,
                "largest_loss": 0.0,
                "alerts": compute_risk_alerts(None, [], 0.0, cfg),
            },
            "notifications": [],
            "unread_notifications": 0,
            "settings": cfg_dict,
            "server_utc": now_ts,
        }

    pos_res = await db.execute(
        select(OpenPosition)
        .where(OpenPosition.account_key == account.account_key)
        .order_by(desc(OpenPosition.open_time))
    )
    all_positions = list(pos_res.scalars().all())
    positions = _apply_magic_and_symbol_filter(all_positions, monitored_symbols, magic_filter)

    closed_res = await db.execute(
        select(ClosedTrade)
        .where(ClosedTrade.account_key == account.account_key)
        .order_by(desc(ClosedTrade.close_time))
    )
    all_closed = list(closed_res.scalars().all())
    closed_trades = _apply_magic_and_symbol_filter(all_closed, monitored_symbols, magic_filter)

    day_start = _utc_day_start(account.server_time or now_ts)
    week_start = _utc_week_start(account.server_time or now_ts)
    month_start = _utc_month_start(account.server_time or now_ts)

    today_realized = sum(t.net_profit for t in closed_trades if t.close_time >= day_start)
    week_realized = sum(t.net_profit for t in closed_trades if t.close_time >= week_start)
    month_realized = sum(t.net_profit for t in closed_trades if t.close_time >= month_start)
    overall_realized = sum(t.net_profit for t in closed_trades)

    floating_total = sum(p.net_profit for p in positions) if (monitored_symbols or magic_filter) else account.floating_pnl
    today_total = today_realized + floating_total
    overall_total = overall_realized + floating_total

    start_of_day_balance = account.balance - today_realized
    daily_return_pct = (today_total / start_of_day_balance * 100.0) if start_of_day_balance > 0 else 0.0
    starting_capital = account.balance - overall_realized
    overall_return_pct = (overall_total / starting_capital * 100.0) if starting_capital > 0 else 0.0

    stats = compute_trade_stats(closed_trades, starting_capital if starting_capital > 0 else 0.0)

    # Historical equity/balance/drawdown snapshots (most recent 250 for fast live/mobile sync)
    snap_res = await db.execute(
        select(EquitySnapshot)
        .where(EquitySnapshot.account_key == account.account_key)
        .order_by(EquitySnapshot.timestamp.desc())
        .limit(250)
    )
    snapshots = list(reversed(snap_res.scalars().all()))
    equity_curve = [
        {
            "timestamp": s.timestamp,
            "balance": round(s.balance, 2),
            "equity": round(s.equity, 2),
            "floating_pnl": round(s.floating_pnl, 2),
            "drawdown_pct": round(s.drawdown_pct, 2),
        }
        for s in snapshots
    ]

    # Activity feed (last 30 for fast live/mobile sync)
    ev_res = await db.execute(
        select(ActivityEvent)
        .where(ActivityEvent.account_key == account.account_key)
        .order_by(desc(ActivityEvent.timestamp), desc(ActivityEvent.id))
        .limit(30)
    )
    events = list(ev_res.scalars().all())
    activity_feed = [
        {
            "id": e.id,
            "event_type": e.event_type,
            "severity": e.severity,
            "timestamp": e.timestamp,
            "symbol": e.symbol,
            "ticket": e.ticket,
            "magic": e.magic,
            "order_type": e.order_type,
            "lots": e.lots,
            "price": e.price,
            "net_profit": e.net_profit,
            "message": e.message,
            "source": e.source,
        }
        for e in events
    ]

    # EA monitor stats (for monitored magic numbers or all non-zero EA magics)
    ea_magics = {account.magic_a, account.magic_b} - {0}
    ea_positions = [p for p in all_positions if (p.magic in ea_magics or (not ea_magics and p.magic != 0))]
    ea_closed = [t for t in all_closed if (t.magic in ea_magics or (not ea_magics and t.magic != 0))]
    ea_daily_pnl = sum(t.net_profit for t in ea_closed if t.close_time >= day_start) + sum(p.net_profit for p in ea_positions)
    ea_total_pnl = sum(t.net_profit for t in ea_closed) + sum(p.net_profit for p in ea_positions)

    last_opened = next((e for e in events if e.event_type in ("trade_opened", "buy_executed", "sell_executed")), None)
    last_closed = next((e for e in events if e.event_type == "trade_closed"), None)
    last_modified = next((e for e in events if e.event_type in ("sl_modified", "tp_modified")), None)

    # Multi-symbol aggregation
    sym_map: Dict[str, Dict[str, Any]] = {}
    for p in positions:
        rec = sym_map.setdefault(
            p.symbol,
            {
                "symbol": p.symbol,
                "open_positions": 0,
                "open_lots": 0.0,
                "floating_pnl": 0.0,
                "realized_pnl": 0.0,
                "total_trades": 0,
                "winning_trades": 0,
                "win_rate": 0.0,
            },
        )
        rec["open_positions"] += 1
        rec["open_lots"] += p.lots
        rec["floating_pnl"] += p.net_profit

    for t in closed_trades:
        rec = sym_map.setdefault(
            t.symbol,
            {
                "symbol": t.symbol,
                "open_positions": 0,
                "open_lots": 0.0,
                "floating_pnl": 0.0,
                "realized_pnl": 0.0,
                "total_trades": 0,
                "winning_trades": 0,
                "win_rate": 0.0,
            },
        )
        rec["total_trades"] += 1
        rec["realized_pnl"] += t.net_profit
        if t.net_profit > 0:
            rec["winning_trades"] += 1

    symbols_list = []
    for rec in sym_map.values():
        rec["open_lots"] = round(rec["open_lots"], 2)
        rec["floating_pnl"] = round(rec["floating_pnl"], 2)
        rec["realized_pnl"] = round(rec["realized_pnl"], 2)
        rec["net_pnl"] = round(rec["floating_pnl"] + rec["realized_pnl"], 2)
        rec["win_rate"] = round((rec["winning_trades"] / rec["total_trades"] * 100.0), 2) if rec["total_trades"] else 0.0
        symbols_list.append(rec)
    symbols_list.sort(key=lambda x: x["net_pnl"], reverse=True)

    # Open exposure & lots
    total_open_lots = round(sum(p.lots for p in positions), 2)
    total_open_exposure = round(sum(p.lots * p.contract_size * p.current_price for p in positions), 2)

    # Notifications
    notif_res = await db.execute(
        select(NotificationRecord)
        .where(NotificationRecord.account_key == account.account_key)
        .order_by(desc(NotificationRecord.timestamp), desc(NotificationRecord.id))
        .limit(50)
    )
    notifs = list(notif_res.scalars().all())

    alerts = compute_risk_alerts(account, positions, today_realized, cfg)

    return {
        "connected": account.bridge_connected,
        "account": {
            "account_masked": account.account_masked,
            "account_name": account.account_name,
            "broker": account.broker,
            "server": account.server,
            "currency": account.currency,
            "leverage": account.leverage,
            "is_demo": account.is_demo,
            "trade_allowed": account.trade_allowed,
            "terminal_connected": account.terminal_connected,
            "bridge_connected": account.bridge_connected,
            "transport_mode": account.transport_mode,
            "terminal_build": account.terminal_build,
            "ping_ms": account.ping_ms,
            "experts_enabled": account.experts_enabled,
            "last_sync_utc": account.last_sync_utc,
            "server_time": account.server_time,
            "pending_orders": account.pending_orders,
        },
        "overview": {
            "balance": round(account.balance, 2),
            "equity": round(account.equity, 2),
            "floating_pnl": round(floating_total, 2),
            "today_realized_pnl": round(today_realized, 2),
            "today_total_pnl": round(today_total, 2),
            "total_profit": stats["total_profit"],
            "total_loss": stats["total_loss"],
            "current_drawdown_pct": round(account.current_drawdown_pct, 2),
            "current_drawdown_abs": round(account.current_drawdown_abs, 2),
            "max_drawdown_pct": round(account.max_drawdown_pct, 2),
            "max_drawdown_abs": round(account.max_drawdown_abs, 2),
            "free_margin": round(account.free_margin, 2),
            "used_margin": round(account.margin, 2),
            "margin_level": round(account.margin_level, 2),
            "open_positions_count": len(positions),
            "total_trades": stats["total_trades"],
        },
        "pnl_summary": {
            "floating_pnl": round(floating_total, 2),
            "realized_pnl": round(overall_realized, 2),
            "daily_pnl": round(today_total, 2),
            "weekly_pnl": round(week_realized + floating_total, 2),
            "monthly_pnl": round(month_realized + floating_total, 2),
            "overall_pnl": round(overall_total, 2),
            "daily_return_pct": round(daily_return_pct, 2),
            "overall_return_pct": round(overall_return_pct, 2),
        },
        "open_positions": [serialize_position(p, account.server_time or now_ts) for p in positions],
        "recent_trades": [serialize_closed_trade(t) for t in closed_trades[:12]],
        "analytics": stats,
        "equity_curve": equity_curve,
        "ea_monitor": {
            "ea_status": account.ea_status,
            "ea_name": account.monitored_ea,
            "connection_status": "Connected" if account.bridge_connected else "Disconnected",
            "connected_account": account.account_masked,
            "chart_symbol": account.chart_symbol,
            "chart_period": account.chart_period,
            "magic_numbers": sorted(ea_magics | ({p.magic for p in all_positions if p.magic != 0})),
            "last_activity_ts": events[0].timestamp if events else account.last_sync_utc,
            "last_trade_opened": last_opened.timestamp if last_opened else None,
            "last_trade_closed": last_closed.timestamp if last_closed else None,
            "last_order_modified": last_modified.timestamp if last_modified else None,
            "ea_open_positions": len(ea_positions),
            "ea_daily_pnl": round(ea_daily_pnl, 2),
            "ea_total_pnl": round(ea_total_pnl, 2),
            "internal_strategy_note": "Not exposed by EA",
        },
        "activity_feed": activity_feed,
        "symbols": symbols_list,
        "risk": {
            "daily_profit_target": cfg.daily_profit_target,
            "daily_loss_limit": cfg.daily_loss_limit,
            "max_account_drawdown_pct": cfg.max_drawdown_pct,
            "current_drawdown_pct": round(account.current_drawdown_pct, 2),
            "risk_per_trade_pct": cfg.risk_per_trade_pct,
            "total_open_exposure": total_open_exposure,
            "total_open_lots": total_open_lots,
            "consecutive_wins": stats["consecutive_wins"],
            "consecutive_losses": stats["consecutive_losses"],
            "largest_win": stats["largest_win"],
            "largest_loss": stats["largest_loss"],
            "alerts": alerts,
        },
        "notifications": [
            {
                "id": n.id,
                "category": n.category,
                "severity": n.severity,
                "title": n.title,
                "message": n.message,
                "timestamp": n.timestamp,
                "read": n.read,
            }
            for n in notifs
        ],
        "unread_notifications": sum(1 for n in notifs if not n.read),
        "settings": cfg_dict,
        "server_utc": now_ts,
    }


def compute_detailed_analytics(
    closed_trades: List[ClosedTrade],
    snapshots: List[EquitySnapshot],
) -> Dict[str, Any]:
    """Compute deep performance breakdowns (daily, weekly, monthly, symbol, direction, hourly)."""
    summary = compute_trade_stats(closed_trades)

    daily: Dict[str, Dict[str, Any]] = {}
    weekly: Dict[str, Dict[str, Any]] = {}
    monthly: Dict[str, Dict[str, Any]] = {}
    by_symbol: Dict[str, Dict[str, Any]] = {}
    by_direction: Dict[str, Dict[str, Any]] = {
        "BUY": {"direction": "BUY", "trades": 0, "wins": 0, "net_pnl": 0.0, "lots": 0.0},
        "SELL": {"direction": "SELL", "trades": 0, "wins": 0, "net_pnl": 0.0, "lots": 0.0},
    }
    by_hour: Dict[int, Dict[str, Any]] = {
        h: {"hour": h, "label": f"{h:02d}:00", "trades": 0, "wins": 0, "net_pnl": 0.0}
        for h in range(24)
    }

    for t in sorted(closed_trades, key=lambda x: x.close_time):
        dt_close = datetime.fromtimestamp(t.close_time, tz=timezone.utc)
        dt_open = datetime.fromtimestamp(t.open_time, tz=timezone.utc)

        d_key = dt_close.strftime("%Y-%m-%d")
        d_rec = daily.setdefault(d_key, {"period": d_key, "trades": 0, "wins": 0, "net_pnl": 0.0})
        d_rec["trades"] += 1
        d_rec["net_pnl"] += t.net_profit
        if t.net_profit > 0:
            d_rec["wins"] += 1

        iso_year, iso_week, _ = dt_close.isocalendar()
        w_key = f"{iso_year}-W{iso_week:02d}"
        w_rec = weekly.setdefault(w_key, {"period": w_key, "trades": 0, "wins": 0, "net_pnl": 0.0})
        w_rec["trades"] += 1
        w_rec["net_pnl"] += t.net_profit
        if t.net_profit > 0:
            w_rec["wins"] += 1

        m_key = dt_close.strftime("%Y-%m")
        m_rec = monthly.setdefault(m_key, {"period": m_key, "trades": 0, "wins": 0, "net_pnl": 0.0})
        m_rec["trades"] += 1
        m_rec["net_pnl"] += t.net_profit
        if t.net_profit > 0:
            m_rec["wins"] += 1

        s_rec = by_symbol.setdefault(t.symbol, {"symbol": t.symbol, "trades": 0, "wins": 0, "net_pnl": 0.0, "lots": 0.0})
        s_rec["trades"] += 1
        s_rec["net_pnl"] += t.net_profit
        s_rec["lots"] += t.lots
        if t.net_profit > 0:
            s_rec["wins"] += 1

        dir_key = "BUY" if t.order_type.upper() == "BUY" else "SELL"
        by_direction[dir_key]["trades"] += 1
        by_direction[dir_key]["net_pnl"] += t.net_profit
        by_direction[dir_key]["lots"] += t.lots
        if t.net_profit > 0:
            by_direction[dir_key]["wins"] += 1

        h_rec = by_hour[dt_open.hour]
        h_rec["trades"] += 1
        h_rec["net_pnl"] += t.net_profit
        if t.net_profit > 0:
            h_rec["wins"] += 1

    def _finalize_periods(d: Dict[str, Dict[str, Any]]) -> List[Dict[str, Any]]:
        out = []
        cum = 0.0
        for rec in d.values():
            cum += rec["net_pnl"]
            out.append({
                "period": rec["period"],
                "trades": rec["trades"],
                "wins": rec["wins"],
                "win_rate": round(rec["wins"] / rec["trades"] * 100.0, 2) if rec["trades"] else 0.0,
                "net_pnl": round(rec["net_pnl"], 2),
                "cumulative_pnl": round(cum, 2),
            })
        return out

    symbol_rows = []
    for rec in by_symbol.values():
        symbol_rows.append({
            "symbol": rec["symbol"],
            "trades": rec["trades"],
            "wins": rec["wins"],
            "win_rate": round(rec["wins"] / rec["trades"] * 100.0, 2) if rec["trades"] else 0.0,
            "net_pnl": round(rec["net_pnl"], 2),
            "lots": round(rec["lots"], 2),
        })
    symbol_rows.sort(key=lambda r: r["net_pnl"], reverse=True)

    direction_rows = []
    for rec in by_direction.values():
        direction_rows.append({
            "direction": rec["direction"],
            "trades": rec["trades"],
            "wins": rec["wins"],
            "win_rate": round(rec["wins"] / rec["trades"] * 100.0, 2) if rec["trades"] else 0.0,
            "net_pnl": round(rec["net_pnl"], 2),
            "lots": round(rec["lots"], 2),
        })

    hourly_rows = [
        {
            **rec,
            "net_pnl": round(rec["net_pnl"], 2),
            "win_rate": round(rec["wins"] / rec["trades"] * 100.0, 2) if rec["trades"] else 0.0,
        }
        for rec in by_hour.values()
    ]

    curves = [
        {
            "timestamp": s.timestamp,
            "balance": round(s.balance, 2),
            "equity": round(s.equity, 2),
            "floating_pnl": round(s.floating_pnl, 2),
            "drawdown_pct": round(s.drawdown_pct, 2),
            "drawdown_abs": round(s.drawdown_abs, 2),
        }
        for s in snapshots
    ]

    return {
        "summary": summary,
        "daily_performance": _finalize_periods(daily),
        "weekly_performance": _finalize_periods(weekly),
        "monthly_performance": _finalize_periods(monthly),
        "symbol_performance": symbol_rows,
        "direction_performance": direction_rows,
        "hourly_performance": hourly_rows,
        "curves": curves,
    }
