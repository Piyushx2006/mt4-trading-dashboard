"""Backend test suite for MT4 bridge ingestion, deduplication, analytics, and reconnection."""

from __future__ import annotations

import asyncio
import os
import time
from typing import Any, Dict

os.environ["MT4_DASH_DATABASE_URL"] = "sqlite+aiosqlite:///./test_mt4_dashboard.db"

import pytest
from httpx import ASGITransport, AsyncClient

from app.config import settings
from app.database import Base, engine
from app.main import app


def _sample_snapshot(
    seq: int = 1,
    balance: float = 5421.32,
    equity: float = 5467.18,
    floating: float = 45.86,
    open_positions=None,
    closed_trades=None,
    connected: bool = True,
) -> Dict[str, Any]:
    now = int(time.time())
    return {
        "schema_version": 1,
        "bridge_version": "1.0.0",
        "seq": seq,
        "sent_at_utc": now,
        "server_time": now,
        "history_included": closed_trades is not None,
        "history_total_count": len(closed_trades or []),
        "account": {
            "account_number": "22752174",
            "account_name": "Piyush Trading",
            "broker": "Exness Technologies Ltd",
            "server": "Exness-MT4Real12",
            "currency": "USD",
            "leverage": 500,
            "is_demo": False,
            "trade_allowed": True,
            "connected": connected,
            "balance": balance,
            "equity": equity,
            "floating_pnl": floating,
            "margin": 124.50,
            "free_margin": equity - 124.50,
            "margin_level": (equity / 124.50) * 100.0,
            "credit": 0.0,
            "stopout_level": 0,
            "stopout_mode": 0,
            "pending_orders": 0,
        },
        "terminal": {
            "chart_symbol": "XAUUSDm",
            "chart_period": 30,
            "terminal_build": 1492,
            "ping_ms": 24,
            "experts_enabled": True,
            "dlls_allowed": False,
            "data_path": "C:\\MT4",
            "monitored_ea": "GOLD_MT4",
            "magic_a": 7799,
            "magic_b": 9977,
        },
        "open_positions": open_positions if open_positions is not None else [],
        "closed_trades": closed_trades,
        "bridge_events": [],
    }


@pytest.fixture(autouse=True)
def setup_clean_db():
    prev_key = settings.dashboard_api_key
    settings.dashboard_api_key = ""

    async def _reset():
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.drop_all)
            await conn.run_sync(Base.metadata.create_all)

    asyncio.run(_reset())
    yield
    settings.dashboard_api_key = prev_key


def test_auth_required_for_bridge_ingest():
    async def _run():
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            res = await client.post("/api/v1/bridge/ingest", json=_sample_snapshot())
            assert res.status_code == 401

            res_bad = await client.post(
                "/api/v1/bridge/ingest",
                json=_sample_snapshot(),
                headers={"X-Bridge-Token": "wrong-token"},
            )
            assert res_bad.status_code == 401

    asyncio.run(_run())


def test_account_masking_open_close_dedup_and_analytics():
    async def _run():
        now = int(time.time())
        headers = {"X-Bridge-Token": settings.bridge_token}
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            # 1. Initial sync with 2 open positions + 2 closed trades
            snap1 = _sample_snapshot(
                seq=1,
                balance=5000.00,
                equity=5045.86,
                floating=45.86,
                open_positions=[
                    {
                        "ticket": 1001,
                        "symbol": "XAUUSDm",
                        "order_type": "BUY",
                        "lots": 0.20,
                        "open_price": 2631.45,
                        "current_price": 2633.12,
                        "sl": 2628.00,
                        "tp": 2640.00,
                        "profit": 35.40,
                        "swap": -0.50,
                        "commission": -1.50,
                        "net_profit": 33.40,
                        "open_time": now - 600,
                        "magic": 7799,
                        "comment": "Engine A",
                        "digits": 2,
                        "contract_size": 100.0,
                        "tick_value": 1.0,
                        "tick_size": 0.01,
                    },
                    {
                        "ticket": 1002,
                        "symbol": "US100m",
                        "order_type": "SELL",
                        "lots": 0.10,
                        "open_price": 21145.30,
                        "current_price": 21142.80,
                        "sl": 21150.00,
                        "tp": 21138.00,
                        "profit": 13.00,
                        "swap": 0.00,
                        "commission": -0.54,
                        "net_profit": 12.46,
                        "open_time": now - 1200,
                        "magic": 9977,
                        "comment": "Engine B",
                        "digits": 2,
                        "contract_size": 1.0,
                        "tick_value": 1.0,
                        "tick_size": 0.01,
                    },
                ],
                closed_trades=[
                    {
                        "ticket": 901,
                        "symbol": "XAUUSDm",
                        "order_type": "BUY",
                        "lots": 0.10,
                        "open_price": 2620.00,
                        "close_price": 2625.00,
                        "sl": 2615.00,
                        "tp": 2625.00,
                        "profit": 50.00,
                        "swap": -1.00,
                        "commission": -0.80,
                        "net_profit": 48.20,
                        "open_time": now - 7200,
                        "close_time": now - 3600,
                        "magic": 7799,
                        "comment": "",
                        "digits": 2,
                    },
                    {
                        "ticket": 902,
                        "symbol": "XAUUSDm",
                        "order_type": "SELL",
                        "lots": 0.10,
                        "open_price": 2628.00,
                        "close_price": 2629.00,
                        "sl": 2630.00,
                        "tp": 2622.00,
                        "profit": -10.00,
                        "swap": 0.00,
                        "commission": -0.20,
                        "net_profit": -10.20,
                        "open_time": now - 3500,
                        "close_time": now - 1800,
                        "magic": 7799,
                        "comment": "from #900",
                        "digits": 2,
                    },
                ],
            )
            r1 = await client.post("/api/v1/bridge/ingest", json=snap1, headers=headers)
            assert r1.status_code == 200

            state1 = (await client.get("/api/v1/dashboard/state")).json()
            assert state1["account"]["account_masked"] == "#****2174"
            assert "22752174" not in str(state1["account"])
            assert state1["overview"]["open_positions_count"] == 2
            assert state1["overview"]["total_trades"] == 2
            assert state1["overview"]["today_realized_pnl"] == 38.00
            assert state1["overview"]["floating_pnl"] == 45.86

            # 2. Duplicate closed trade submission must NOT double-count
            snap2 = _sample_snapshot(
                seq=2,
                balance=5000.00,
                equity=5045.86,
                floating=45.86,
                open_positions=snap1["open_positions"],
                closed_trades=snap1["closed_trades"],
            )
            await client.post("/api/v1/bridge/ingest", json=snap2, headers=headers)
            state2 = (await client.get("/api/v1/dashboard/state")).json()
            assert state2["overview"]["total_trades"] == 2

            # 3. Modify SL on #1001 and close #1002
            mod_pos = dict(snap1["open_positions"][0])
            mod_pos["sl"] = 2630.00
            closed_1002 = {
                "ticket": 1002,
                "symbol": "US100m",
                "order_type": "SELL",
                "lots": 0.10,
                "open_price": 21145.30,
                "close_price": 21138.00,
                "sl": 21150.00,
                "tp": 21138.00,
                "profit": 73.00,
                "swap": 0.00,
                "commission": -0.54,
                "net_profit": 72.46,
                "open_time": now - 1200,
                "close_time": now,
                "magic": 9977,
                "comment": "Engine B",
                "digits": 2,
            }
            snap3 = _sample_snapshot(
                seq=3,
                balance=5072.46,
                equity=5105.86,
                floating=33.40,
                open_positions=[mod_pos],
                closed_trades=snap1["closed_trades"] + [closed_1002],
            )
            await client.post("/api/v1/bridge/ingest", json=snap3, headers=headers)
            state3 = (await client.get("/api/v1/dashboard/state")).json()
            assert state3["overview"]["open_positions_count"] == 1
            assert state3["overview"]["total_trades"] == 3
            event_types = [e["event_type"] for e in state3["activity_feed"]]
            assert "sl_modified" in event_types
            assert "trade_closed" in event_types

            # 4. CSV export works and includes all 3 closed trades
            csv_res = await client.get("/api/v1/trades/export.csv")
            assert csv_res.status_code == 200
            assert "XAUUSDm" in csv_res.text
            assert "US100m" in csv_res.text

            # 5. Drawdown & risk alerts work cleanly on equity drop
            snap4 = _sample_snapshot(
                seq=4,
                balance=5072.46,
                equity=4850.00,
                floating=-222.46,
                open_positions=[{**mod_pos, "profit": -220.46, "net_profit": -222.46}],
                closed_trades=None,
            )
            await client.post("/api/v1/bridge/ingest", json=snap4, headers=headers)
            state4 = (await client.get("/api/v1/dashboard/state")).json()
            assert state4["overview"]["current_drawdown_abs"] > 0
            assert state4["overview"]["current_drawdown_pct"] > 0
            alert_ids = {a["id"] for a in state4["risk"]["alerts"]}
            assert "high_floating_loss" in alert_ids

            # 6. Trade filters, positions sorting, analytics, and settings update
            win_buy = (await client.get("/api/v1/trades?period=today&outcome=win&direction=BUY&symbol=XAUUSDm")).json()
            assert win_buy["count"] == 1
            assert win_buy["trades"][0]["ticket"] == 901

            pos_sorted = (await client.get("/api/v1/positions?sort_by=profit&sort_dir=asc")).json()
            assert len(pos_sorted["positions"]) == 1
            assert pos_sorted["positions"][0]["ticket"] == 1001

            analytics = (await client.get("/api/v1/analytics")).json()
            assert analytics["summary"]["total_trades"] == 3
            assert len(analytics["symbol_performance"]) == 2
            assert len(analytics["hourly_performance"]) == 24

            upd = await client.put("/api/v1/settings", json={"daily_loss_limit": 300.0, "monitored_symbols": ["XAUUSDm"]})
            assert upd.status_code == 200
            assert upd.json()["daily_loss_limit"] == 300.0
            assert upd.json()["monitored_symbols"] == ["XAUUSDm"]

    asyncio.run(_run())


def test_dashboard_api_key_protection():
    async def _run():
        prev_key = settings.dashboard_api_key
        settings.dashboard_api_key = "super-secret-dash-key"
        try:
            transport = ASGITransport(app=app)
            async with AsyncClient(transport=transport, base_url="http://test") as client:
                r_unauth = await client.get("/api/v1/dashboard/state")
                assert r_unauth.status_code == 401

                r_bad = await client.get(
                    "/api/v1/dashboard/state",
                    headers={"X-Dashboard-Key": "wrong"},
                )
                assert r_bad.status_code == 401

                r_ok = await client.get(
                    "/api/v1/dashboard/state",
                    headers={"X-Dashboard-Key": "super-secret-dash-key"},
                )
                assert r_ok.status_code == 200
        finally:
            settings.dashboard_api_key = prev_key

    asyncio.run(_run())


def test_reconnection_and_non_usd_currency_handling():
    async def _run():
        from app.database import AsyncSessionLocal
        from app.models import AccountState
        from sqlalchemy import update

        headers = {"X-Bridge-Token": settings.bridge_token}
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            snap = _sample_snapshot(seq=10, balance=10000.0, equity=10120.0, floating=120.0)
            snap["account"]["currency"] = "EUR"
            await client.post("/api/v1/bridge/ingest", json=snap, headers=headers)

            # Simulate watchdog marking bridge disconnected
            async with AsyncSessionLocal() as db:
                await db.execute(update(AccountState).values(bridge_connected=False, terminal_connected=False))
                await db.commit()

            disc_state = (await client.get("/api/v1/dashboard/state")).json()
            assert disc_state["connected"] is False

            # Reconnect with new snapshot -> should emit connection_restored event & notification
            snap["seq"] = 11
            await client.post("/api/v1/bridge/ingest", json=snap, headers=headers)
            reconn_state = (await client.get("/api/v1/dashboard/state")).json()
            assert reconn_state["connected"] is True
            assert reconn_state["account"]["currency"] == "EUR"
            ev_types = [e["event_type"] for e in reconn_state["activity_feed"]]
            assert "connection_restored" in ev_types

    asyncio.run(_run())
