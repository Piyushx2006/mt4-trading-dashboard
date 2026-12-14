"""REST and WebSocket API routes for the MT4 Trading Dashboard."""

from __future__ import annotations

import csv
import hmac
import io
import json
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException, Query, WebSocket, WebSocketDisconnect, status
from fastapi.responses import StreamingResponse
from sqlalchemy import desc, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from .analytics import (
    build_dashboard_bundle,
    compute_detailed_analytics,
    get_or_create_settings,
    serialize_closed_trade,
    serialize_position,
    serialize_settings,
)
from .config import discover_mt4_terminal_dirs, settings
from .database import AsyncSessionLocal, get_db
from .ingest import ingest_snapshot
from .models import (
    AccountState,
    ClosedTrade,
    EquitySnapshot,
    NotificationRecord,
    OpenPosition,
)
from .schemas import BridgeSnapshotPayload, SettingsUpdatePayload
from .watchers import get_bridge_snapshot_paths
from .ws import ws_manager

router = APIRouter()


def verify_bridge_token(x_bridge_token: Optional[str] = Header(default=None)) -> None:
    """Authenticate incoming MT4 Companion Bridge HTTP pushes."""
    if not x_bridge_token or not hmac.compare_digest(x_bridge_token, settings.bridge_token):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-Bridge-Token",
        )


def verify_dashboard_access(x_dashboard_key: Optional[str] = Header(default=None)) -> None:
    """Protect dashboard API endpoints when MT4_DASH_API_KEY is configured."""
    if not settings.dashboard_api_key:
        return
    if not x_dashboard_key or not hmac.compare_digest(x_dashboard_key, settings.dashboard_api_key):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing X-Dashboard-Key",
        )


@router.get("/api/v1/health")
async def health_check(db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    acc_res = await db.execute(select(AccountState).order_by(desc(AccountState.last_sync_utc)).limit(1))
    acc = acc_res.scalar_one_or_none()
    return {
        "status": "ok",
        "auth_required": bool(settings.dashboard_api_key),
        "server_utc": int(time.time()),
        "ws_clients": ws_manager.client_count,
        "mt4_connected": bool(acc and acc.bridge_connected),
        "transport_mode": acc.transport_mode if acc else "none",
        "last_sync_utc": acc.last_sync_utc if acc else 0,
        "database_backend": "sqlite" if settings.database_url.startswith("sqlite") else "postgresql",
    }


@router.post("/api/v1/bridge/ingest", dependencies=[Depends(verify_bridge_token)])
async def bridge_ingest(
    payload: BridgeSnapshotPayload,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    return await ingest_snapshot(db, payload, transport_source="http")


@router.get("/api/v1/dashboard/state", dependencies=[Depends(verify_dashboard_access)])
async def get_dashboard_state(db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    return await build_dashboard_bundle(db)


@router.get("/api/v1/positions", dependencies=[Depends(verify_dashboard_access)])
async def get_open_positions(
    sort_by: str = Query(default="open_time"),
    sort_dir: str = Query(default="desc"),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    now_ts = int(time.time())
    acc_res = await db.execute(select(AccountState).order_by(desc(AccountState.last_sync_utc)).limit(1))
    acc = acc_res.scalar_one_or_none()
    if acc is None:
        return {"positions": [], "total_floating_pnl": 0.0, "total_lots": 0.0}

    pos_res = await db.execute(select(OpenPosition).where(OpenPosition.account_key == acc.account_key))
    ref_ts = acc.server_time or now_ts
    positions = [serialize_position(p, ref_ts) for p in pos_res.scalars().all()]

    sort_key_map = {
        "profit": lambda x: x["net_profit"],
        "symbol": lambda x: x["symbol"],
        "lots": lambda x: x["lots"],
        "open_time": lambda x: x["open_time"],
    }
    key_fn = sort_key_map.get(sort_by, sort_key_map["open_time"])
    positions.sort(key=key_fn, reverse=(sort_dir.lower() != "asc"))

    return {
        "positions": positions,
        "total_floating_pnl": round(sum(p["net_profit"] for p in positions), 2),
        "total_lots": round(sum(p["lots"] for p in positions), 2),
    }


def _resolve_date_range(
    period: Optional[str],
    start_date: Optional[str],
    end_date: Optional[str],
) -> tuple[Optional[int], Optional[int]]:
    now = datetime.now(tz=timezone.utc)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)

    if period == "today":
        return int(today_start.timestamp()), None
    if period == "yesterday":
        y_start = today_start - timedelta(days=1)
        return int(y_start.timestamp()), int(today_start.timestamp()) - 1
    if period == "7d":
        return int((today_start - timedelta(days=6)).timestamp()), None
    if period == "30d":
        return int((today_start - timedelta(days=29)).timestamp()), None
    if period == "this_month":
        m_start = today_start.replace(day=1)
        return int(m_start.timestamp()), None
    if period == "custom":
        s_ts = None
        e_ts = None
        if start_date:
            s_ts = int(datetime.strptime(start_date, "%Y-%m-%d").replace(tzinfo=timezone.utc).timestamp())
        if end_date:
            e_dt = datetime.strptime(end_date, "%Y-%m-%d").replace(hour=23, minute=59, second=59, tzinfo=timezone.utc)
            e_ts = int(e_dt.timestamp())
        return s_ts, e_ts
    return None, None


async def _query_filtered_trades(
    db: AsyncSession,
    period: Optional[str],
    start_date: Optional[str],
    end_date: Optional[str],
    outcome: Optional[str],
    direction: Optional[str],
    symbol: Optional[str],
    magic: Optional[int],
) -> List[ClosedTrade]:
    acc_res = await db.execute(select(AccountState).order_by(desc(AccountState.last_sync_utc)).limit(1))
    acc = acc_res.scalar_one_or_none()
    if acc is None:
        return []

    stmt = select(ClosedTrade).where(ClosedTrade.account_key == acc.account_key)
    s_ts, e_ts = _resolve_date_range(period, start_date, end_date)
    if s_ts is not None:
        stmt = stmt.where(ClosedTrade.close_time >= s_ts)
    if e_ts is not None:
        stmt = stmt.where(ClosedTrade.close_time <= e_ts)
    if outcome == "win":
        stmt = stmt.where(ClosedTrade.net_profit > 0)
    elif outcome == "loss":
        stmt = stmt.where(ClosedTrade.net_profit < 0)
    if direction and direction.upper() in ("BUY", "SELL"):
        stmt = stmt.where(ClosedTrade.order_type == direction.upper())
    if symbol and symbol.upper() != "ALL":
        stmt = stmt.where(ClosedTrade.symbol == symbol)
    if magic is not None:
        stmt = stmt.where(ClosedTrade.magic == magic)

    stmt = stmt.order_by(desc(ClosedTrade.close_time), desc(ClosedTrade.ticket))
    res = await db.execute(stmt)
    return list(res.scalars().all())


@router.get("/api/v1/trades", dependencies=[Depends(verify_dashboard_access)])
async def get_trade_history(
    period: Optional[str] = Query(default=None),
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    outcome: Optional[str] = Query(default=None),
    direction: Optional[str] = Query(default=None),
    symbol: Optional[str] = Query(default=None),
    magic: Optional[int] = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    trades = await _query_filtered_trades(db, period, start_date, end_date, outcome, direction, symbol, magic)
    rows = [serialize_closed_trade(t) for t in trades]
    net_total = round(sum(r["net_profit"] for r in rows), 2)
    wins = sum(1 for r in rows if r["net_profit"] > 0)
    return {
        "trades": rows,
        "count": len(rows),
        "net_profit": net_total,
        "win_rate": round((wins / len(rows) * 100.0), 2) if rows else 0.0,
    }


@router.get("/api/v1/trades/export.csv", dependencies=[Depends(verify_dashboard_access)])
async def export_trades_csv(
    period: Optional[str] = Query(default=None),
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    outcome: Optional[str] = Query(default=None),
    direction: Optional[str] = Query(default=None),
    symbol: Optional[str] = Query(default=None),
    magic: Optional[int] = Query(default=None),
    db: AsyncSession = Depends(get_db),
):
    trades = await _query_filtered_trades(db, period, start_date, end_date, outcome, direction, symbol, magic)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        "Ticket", "Symbol", "Direction", "Lots", "EntryPrice", "ExitPrice",
        "SL", "TP", "GrossProfit", "Commission", "Swap", "NetProfit",
        "OpenTimeUTC", "CloseTimeUTC", "DurationSec", "MagicNumber", "EA", "Comment",
    ])
    for t in trades:
        writer.writerow([
            t.ticket,
            t.symbol,
            t.order_type,
            t.lots,
            t.open_price,
            t.close_price,
            t.sl,
            t.tp,
            t.profit,
            t.commission,
            t.swap,
            t.net_profit,
            datetime.fromtimestamp(t.open_time, tz=timezone.utc).isoformat(),
            datetime.fromtimestamp(t.close_time, tz=timezone.utc).isoformat(),
            t.duration_sec,
            t.magic,
            t.ea_label,
            t.comment,
        ])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=mt4_trade_history.csv"},
    )


@router.get("/api/v1/analytics", dependencies=[Depends(verify_dashboard_access)])
async def get_analytics(db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    acc_res = await db.execute(select(AccountState).order_by(desc(AccountState.last_sync_utc)).limit(1))
    acc = acc_res.scalar_one_or_none()
    if acc is None:
        return compute_detailed_analytics([], [])

    closed_res = await db.execute(select(ClosedTrade).where(ClosedTrade.account_key == acc.account_key))
    snap_res = await db.execute(
        select(EquitySnapshot)
        .where(EquitySnapshot.account_key == acc.account_key)
        .order_by(EquitySnapshot.timestamp.asc())
        .limit(2000)
    )
    return compute_detailed_analytics(list(closed_res.scalars().all()), list(snap_res.scalars().all()))


@router.post("/api/v1/notifications/read", dependencies=[Depends(verify_dashboard_access)])
async def mark_notifications_read(
    notification_id: Optional[int] = Query(default=None),
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    stmt = update(NotificationRecord).values(read=True)
    if notification_id is not None:
        stmt = stmt.where(NotificationRecord.id == notification_id)
    await db.execute(stmt)
    await db.commit()
    bundle = await build_dashboard_bundle(db)
    await ws_manager.broadcast({"type": "state_update", "data": bundle})
    return {"status": "ok"}


@router.get("/api/v1/settings", dependencies=[Depends(verify_dashboard_access)])
async def get_settings(db: AsyncSession = Depends(get_db)) -> Dict[str, Any]:
    cfg = await get_or_create_settings(db)
    return serialize_settings(cfg)


@router.put("/api/v1/settings", dependencies=[Depends(verify_dashboard_access)])
async def update_settings(
    body: SettingsUpdatePayload,
    db: AsyncSession = Depends(get_db),
) -> Dict[str, Any]:
    cfg = await get_or_create_settings(db)
    data = body.model_dump(exclude_unset=True)
    if "monitored_symbols" in data:
        cfg.monitored_symbols_json = json.dumps(data.pop("monitored_symbols"))
    if "magic_filter" in data:
        cfg.magic_filter_json = json.dumps(data.pop("magic_filter"))
    for k, v in data.items():
        if hasattr(cfg, k):
            setattr(cfg, k, v)
    await db.commit()
    bundle = await build_dashboard_bundle(db)
    await ws_manager.broadcast({"type": "state_update", "data": bundle})
    return serialize_settings(cfg)


@router.websocket("/ws/live")
async def websocket_live(websocket: WebSocket, token: Optional[str] = Query(default=None)) -> None:
    if settings.dashboard_api_key:
        if not token or not hmac.compare_digest(token, settings.dashboard_api_key):
            await websocket.close(code=4401)
            return
    await ws_manager.connect(websocket)
    try:
        async with AsyncSessionLocal() as db:
            initial = await build_dashboard_bundle(db)
        await websocket.send_text(json.dumps({"type": "state_update", "data": initial}, default=str))
        while True:
            # Keep connection alive; handle client pings
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_text("pong")
    except WebSocketDisconnect:
        await ws_manager.disconnect(websocket)
    except Exception:
        await ws_manager.disconnect(websocket)
