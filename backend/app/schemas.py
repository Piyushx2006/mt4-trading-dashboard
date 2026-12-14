"""Pydantic schemas for MT4 bridge ingestion and dashboard REST/WebSocket payloads."""

from __future__ import annotations

from typing import List, Optional

from pydantic import BaseModel, Field


class BridgeAccountPayload(BaseModel):
    account_number: str
    account_name: str = ""
    broker: str = ""
    server: str = ""
    currency: str = "USD"
    leverage: int = 100
    is_demo: bool = True
    trade_allowed: bool = False
    connected: bool = False
    balance: float = 0.0
    equity: float = 0.0
    floating_pnl: float = 0.0
    margin: float = 0.0
    free_margin: float = 0.0
    margin_level: float = 0.0
    credit: float = 0.0
    stopout_level: int = 0
    stopout_mode: int = 0
    pending_orders: int = 0


class BridgeTerminalPayload(BaseModel):
    chart_symbol: str = ""
    chart_period: int = 0
    terminal_build: int = 0
    ping_ms: int = 0
    experts_enabled: bool = False
    dlls_allowed: bool = False
    data_path: str = ""
    monitored_ea: str = "GOLD_MT4"
    magic_a: int = 7799
    magic_b: int = 9977


class BridgeOpenPositionPayload(BaseModel):
    ticket: int
    symbol: str
    order_type: str
    lots: float
    open_price: float
    current_price: float
    sl: float = 0.0
    tp: float = 0.0
    profit: float = 0.0
    swap: float = 0.0
    commission: float = 0.0
    net_profit: float = 0.0
    open_time: int
    magic: int = 0
    comment: str = ""
    digits: int = 5
    contract_size: float = 100000.0
    tick_value: float = 0.0
    tick_size: float = 0.0


class BridgeClosedTradePayload(BaseModel):
    ticket: int
    symbol: str
    order_type: str
    lots: float
    open_price: float
    close_price: float
    sl: float = 0.0
    tp: float = 0.0
    profit: float = 0.0
    swap: float = 0.0
    commission: float = 0.0
    net_profit: float = 0.0
    open_time: int
    close_time: int
    magic: int = 0
    comment: str = ""
    digits: int = 5


class BridgeEventPayload(BaseModel):
    event_type: str
    timestamp: int
    message: str


class BridgeSnapshotPayload(BaseModel):
    schema_version: int = 1
    bridge_version: str = "1.0.0"
    seq: int = 0
    sent_at_utc: int = 0
    server_time: int = 0
    history_included: bool = False
    history_total_count: int = 0
    account: BridgeAccountPayload
    terminal: BridgeTerminalPayload
    open_positions: List[BridgeOpenPositionPayload] = Field(default_factory=list)
    closed_trades: Optional[List[BridgeClosedTradePayload]] = None
    bridge_events: List[BridgeEventPayload] = Field(default_factory=list)


class SettingsUpdatePayload(BaseModel):
    daily_profit_target: Optional[float] = None
    daily_loss_limit: Optional[float] = None
    max_drawdown_pct: Optional[float] = None
    risk_per_trade_pct: Optional[float] = None
    max_open_positions_warn: Optional[int] = None
    floating_loss_warn: Optional[float] = None
    refresh_interval_ms: Optional[int] = None
    display_currency: Optional[str] = None
    monitored_symbols: Optional[List[str]] = None
    magic_filter: Optional[List[int]] = None
    notify_trade_open: Optional[bool] = None
    notify_trade_close: Optional[bool] = None
    notify_risk_alerts: Optional[bool] = None
    notify_connection: Optional[bool] = None
    notify_browser: Optional[bool] = None
