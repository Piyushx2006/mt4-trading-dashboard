"""Background watchers for MT4 File Bridge, MT4/MQL4 Logs, and Connection Health."""

from __future__ import annotations

import asyncio
import json
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from sqlalchemy import desc, select

from .analytics import build_dashboard_bundle, get_or_create_settings
from .config import discover_common_files_dir, discover_mt4_terminal_dirs, settings
from .database import AsyncSessionLocal
from .ingest import ingest_snapshot
from .models import AccountState, ActivityEvent, NotificationRecord
from .schemas import BridgeSnapshotPayload
from .ws import ws_manager

_file_mtimes: Dict[str, Tuple[float, int]] = {}
_log_offsets: Dict[str, int] = {}


def get_bridge_snapshot_paths() -> List[Path]:
    """Return all candidate snapshot.json locations across MT4 installations and Common/Files."""
    paths: List[Path] = []
    common = discover_common_files_dir()
    if common is not None:
        paths.append(common / "mt4_bridge" / "snapshot.json")
    for tdir in discover_mt4_terminal_dirs():
        paths.append(tdir / "MQL4" / "Files" / "mt4_bridge" / "snapshot.json")
    return paths


async def file_bridge_watcher_loop(stop_event: asyncio.Event) -> None:
    """Poll MT4 atomic snapshot.json files for zero-config ingestion."""
    while not stop_event.is_set():
        try:
            paths = get_bridge_snapshot_paths()
            # Pick the most recently modified valid snapshot file
            best_path: Optional[Path] = None
            best_mtime = 0.0
            for p in paths:
                if p.exists():
                    st = p.stat()
                    if st.st_mtime > best_mtime:
                        best_mtime = st.st_mtime
                        best_path = p

            if best_path is not None:
                key = str(best_path)
                prev = _file_mtimes.get(key)
                if prev is None or best_mtime > prev[0]:
                    raw = best_path.read_text(encoding="utf-8", errors="ignore").strip()
                    if raw.startswith("{") and raw.endswith("}"):
                        data = json.loads(raw)
                        payload = BridgeSnapshotPayload.model_validate(data)
                        if prev is None or payload.seq != prev[1] or best_mtime > prev[0]:
                            async with AsyncSessionLocal() as db:
                                await ingest_snapshot(db, payload, transport_source="file")
                            _file_mtimes[key] = (best_mtime, payload.seq)
        except Exception:
            # Ignore transient half-write or JSON errors; next poll picks up clean file
            pass

        try:
            await asyncio.wait_for(stop_event.wait(), timeout=0.4)
        except asyncio.TimeoutError:
            pass


_MQL4_LOG_RE = re.compile(r"^\d+\t(\d{2}:\d{2}:\d{2}\.\d{3})\t(.+)$")


def _parse_log_timestamp(file_stem: str, hhmmss: str) -> int:
    try:
        dt = datetime.strptime(f"{file_stem} {hhmmss.split('.')[0]}", "%Y%m%d %H:%M:%S")
        # MT4 log timestamps use local machine time
        return int(dt.timestamp())
    except Exception:
        return int(time.time())


async def mt4_log_watcher_loop(stop_event: asyncio.Event) -> None:
    """Tail MT4 MQL4/Logs and terminal logs for EA lifecycle and order rejection events."""
    while not stop_event.is_set():
        try:
            today_stem = datetime.now().strftime("%Y%m%d")
            terminal_dirs = discover_mt4_terminal_dirs()
            for tdir in terminal_dirs:
                for log_dir in (tdir / "MQL4" / "Logs", tdir / "logs"):
                    log_file = log_dir / f"{today_stem}.log"
                    if not log_file.exists():
                        continue
                    key = str(log_file)
                    # MT4 logs can be UTF-16LE or ANSI/UTF-8
                    raw_bytes = log_file.read_bytes()
                    offset = _log_offsets.get(key)
                    if offset is None:
                        # Start tailing near the end on first sight (last 8 KB) to capture recent init
                        offset = max(0, len(raw_bytes) - 8192)
                    if len(raw_bytes) <= offset:
                        _log_offsets[key] = len(raw_bytes)
                        continue
                    chunk = raw_bytes[offset:]
                    _log_offsets[key] = len(raw_bytes)

                    encoding = "utf-16-le" if raw_bytes.startswith(b"\xff\xfe") or b"\x00" in chunk[:64] else "utf-8"
                    text = chunk.decode(encoding, errors="ignore")
                    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
                    if not lines:
                        continue

                    async with AsyncSessionLocal() as db:
                        acc_res = await db.execute(
                            select(AccountState).order_by(desc(AccountState.last_sync_utc)).limit(1)
                        )
                        account = acc_res.scalar_one_or_none()
                        if account is None:
                            continue

                        ea_name = account.monitored_ea or "GOLD_MT4"
                        changed = False

                        for line in lines:
                            m = _MQL4_LOG_RE.match(line)
                            if not m:
                                continue
                            ts_str, msg = m.group(1), m.group(2).strip()
                            ts = _parse_log_timestamp(today_stem, ts_str)
                            low = msg.lower()

                            event_type = None
                            severity = "info"
                            if ea_name.lower() in low and ("initialized" in low or "loaded successfully" in low) and "uninit" not in low:
                                event_type = "ea_initialized"
                                severity = "success"
                                account.ea_status = "Running"
                            elif ea_name.lower() in low and ("removed" in low or "uninit" in low):
                                event_type = "ea_deinitialized"
                                severity = "warning"
                                account.ea_status = "Stopped"
                            elif "ordersend error" in low or "trade is disabled" in low or "not enough money" in low or "invalid stops" in low:
                                event_type = "trade_rejected"
                                severity = "error"

                            if event_type:
                                dedup = f"log:{account.account_key}:{today_stem}:{ts_str}:{msg[:40]}"
                                exists = await db.execute(
                                    select(ActivityEvent.id).where(ActivityEvent.dedup_key == dedup)
                                )
                                if exists.scalar_one_or_none() is None:
                                    db.add(ActivityEvent(
                                        account_key=account.account_key,
                                        event_type=event_type,
                                        severity=severity,
                                        timestamp=ts,
                                        message=msg,
                                        source="mt4_log",
                                        dedup_key=dedup,
                                    ))
                                    if event_type == "ea_deinitialized":
                                        db.add(NotificationRecord(
                                            account_key=account.account_key,
                                            category="ea",
                                            severity="warning",
                                            title=f"{ea_name} Stopped / Removed",
                                            message=msg,
                                            timestamp=ts,
                                        ))
                                    changed = True

                        if changed:
                            await db.commit()
                            bundle = await build_dashboard_bundle(db)
                            await ws_manager.broadcast({"type": "state_update", "data": bundle})
        except Exception:
            pass

        try:
            await asyncio.wait_for(stop_event.wait(), timeout=2.0)
        except asyncio.TimeoutError:
            pass


async def connection_watchdog_loop(stop_event: asyncio.Event) -> None:
    """Detect MT4 terminal / bridge disconnection when heartbeat times out."""
    while not stop_event.is_set():
        try:
            now_ts = int(time.time())
            async with AsyncSessionLocal() as db:
                res = await db.execute(select(AccountState).where(AccountState.bridge_connected == True))  # noqa: E712
                connected_accounts = list(res.scalars().all())
                cfg = await get_or_create_settings(db)
                changed = False
                for acc in connected_accounts:
                    if acc.last_sync_utc > 0 and (now_ts - acc.last_sync_utc) > settings.connection_timeout_sec:
                        acc.bridge_connected = False
                        acc.terminal_connected = False
                        acc.ea_status = "Unknown"
                        db.add(ActivityEvent(
                            account_key=acc.account_key,
                            event_type="connection_lost",
                            severity="error",
                            timestamp=now_ts,
                            message=f"MT4 bridge heartbeat timed out ({settings.connection_timeout_sec}s) for {acc.account_masked}.",
                            source="watchdog",
                        ))
                        if cfg.notify_connection:
                            db.add(NotificationRecord(
                                account_key=acc.account_key,
                                category="connection",
                                severity="critical",
                                title="MT4 Disconnected",
                                message=f"Lost connection to MT4 terminal ({acc.broker} {acc.account_masked}). Waiting for reconnect...",
                                timestamp=now_ts,
                            ))
                        changed = True

                if changed:
                    await db.commit()
                    bundle = await build_dashboard_bundle(db)
                    await ws_manager.broadcast({"type": "state_update", "data": bundle})
        except Exception:
            pass

        try:
            await asyncio.wait_for(stop_event.wait(), timeout=2.0)
        except asyncio.TimeoutError:
            pass
