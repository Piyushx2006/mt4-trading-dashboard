"""SQLAlchemy ORM models for MT4 accounts, positions, history, snapshots, and events."""

from __future__ import annotations

from sqlalchemy import (
    Boolean,
    Column,
    Float,
    Integer,
    String,
    Text,
    UniqueConstraint,
)

from .database import Base


class AccountState(Base):
    """Latest synchronized state for a connected MT4 account."""

    __tablename__ = "account_states"

    id = Column(Integer, primary_key=True, autoincrement=True)
    account_key = Column(String(128), unique=True, nullable=False, index=True)
    account_masked = Column(String(32), nullable=False)
    account_name = Column(String(128), default="")
    broker = Column(String(128), default="")
    server = Column(String(128), default="")
    currency = Column(String(16), default="USD")
    leverage = Column(Integer, default=100)
    is_demo = Column(Boolean, default=True)
    trade_allowed = Column(Boolean, default=False)
    terminal_connected = Column(Boolean, default=False)
    bridge_connected = Column(Boolean, default=False)
    transport_mode = Column(String(32), default="none")  # http | file | both | none

    balance = Column(Float, default=0.0)
    equity = Column(Float, default=0.0)
    floating_pnl = Column(Float, default=0.0)
    margin = Column(Float, default=0.0)
    free_margin = Column(Float, default=0.0)
    margin_level = Column(Float, default=0.0)
    credit = Column(Float, default=0.0)
    pending_orders = Column(Integer, default=0)

    peak_equity = Column(Float, default=0.0)
    peak_balance = Column(Float, default=0.0)
    current_drawdown_pct = Column(Float, default=0.0)
    current_drawdown_abs = Column(Float, default=0.0)
    max_drawdown_pct = Column(Float, default=0.0)
    max_drawdown_abs = Column(Float, default=0.0)

    chart_symbol = Column(String(32), default="")
    chart_period = Column(Integer, default=0)
    terminal_build = Column(Integer, default=0)
    ping_ms = Column(Integer, default=0)
    experts_enabled = Column(Boolean, default=False)
    monitored_ea = Column(String(64), default="GOLD_MT4")
    ea_status = Column(String(32), default="Unknown")  # Running | Stopped | Unknown
    magic_a = Column(Integer, default=7799)
    magic_b = Column(Integer, default=9977)

    last_sync_utc = Column(Integer, default=0)
    server_time = Column(Integer, default=0)
    last_seq = Column(Integer, default=0)


class EquitySnapshot(Base):
    """Historical balance/equity/drawdown snapshot for real-time curves."""

    __tablename__ = "equity_snapshots"

    id = Column(Integer, primary_key=True, autoincrement=True)
    account_key = Column(String(128), nullable=False, index=True)
    timestamp = Column(Integer, nullable=False, index=True)
    balance = Column(Float, nullable=False)
    equity = Column(Float, nullable=False)
    floating_pnl = Column(Float, nullable=False)
    realized_pnl_total = Column(Float, default=0.0)
    drawdown_pct = Column(Float, default=0.0)
    drawdown_abs = Column(Float, default=0.0)
    margin = Column(Float, default=0.0)
    free_margin = Column(Float, default=0.0)
    open_positions_count = Column(Integer, default=0)


class OpenPosition(Base):
    """Currently active open positions synced from MT4 MODE_TRADES."""

    __tablename__ = "open_positions"
    __table_args__ = (UniqueConstraint("account_key", "ticket", name="uq_open_account_ticket"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    account_key = Column(String(128), nullable=False, index=True)
    ticket = Column(Integer, nullable=False, index=True)
    symbol = Column(String(32), nullable=False, index=True)
    order_type = Column(String(8), nullable=False)  # BUY | SELL
    lots = Column(Float, nullable=False)
    open_price = Column(Float, nullable=False)
    current_price = Column(Float, nullable=False)
    sl = Column(Float, default=0.0)
    tp = Column(Float, default=0.0)
    profit = Column(Float, default=0.0)
    swap = Column(Float, default=0.0)
    commission = Column(Float, default=0.0)
    net_profit = Column(Float, default=0.0)
    open_time = Column(Integer, nullable=False)
    magic = Column(Integer, default=0)
    ea_label = Column(String(64), default="")
    comment = Column(String(128), default="")
    digits = Column(Integer, default=5)
    contract_size = Column(Float, default=100000.0)
    tick_value = Column(Float, default=0.0)
    tick_size = Column(Float, default=0.0)


class ClosedTrade(Base):
    """Deduplicated closed historical trades synced from MT4 MODE_HISTORY."""

    __tablename__ = "closed_trades"
    __table_args__ = (UniqueConstraint("account_key", "ticket", name="uq_closed_account_ticket"),)

    id = Column(Integer, primary_key=True, autoincrement=True)
    account_key = Column(String(128), nullable=False, index=True)
    ticket = Column(Integer, nullable=False, index=True)
    symbol = Column(String(32), nullable=False, index=True)
    order_type = Column(String(8), nullable=False)  # BUY | SELL
    lots = Column(Float, nullable=False)
    open_price = Column(Float, nullable=False)
    close_price = Column(Float, nullable=False)
    sl = Column(Float, default=0.0)
    tp = Column(Float, default=0.0)
    profit = Column(Float, default=0.0)
    swap = Column(Float, default=0.0)
    commission = Column(Float, default=0.0)
    net_profit = Column(Float, default=0.0)
    open_time = Column(Integer, nullable=False, index=True)
    close_time = Column(Integer, nullable=False, index=True)
    duration_sec = Column(Integer, default=0)
    magic = Column(Integer, default=0, index=True)
    ea_label = Column(String(64), default="")
    comment = Column(String(128), default="")
    digits = Column(Integer, default=5)
    is_partial = Column(Boolean, default=False)


class ActivityEvent(Base):
    """Real-time EA, order, and connection event journal."""

    __tablename__ = "activity_events"

    id = Column(Integer, primary_key=True, autoincrement=True)
    account_key = Column(String(128), nullable=False, index=True)
    event_type = Column(String(48), nullable=False, index=True)
    severity = Column(String(16), default="info")  # info | success | warning | error
    timestamp = Column(Integer, nullable=False, index=True)
    symbol = Column(String(32), default="")
    ticket = Column(Integer, nullable=True)
    magic = Column(Integer, nullable=True)
    order_type = Column(String(16), default="")
    lots = Column(Float, nullable=True)
    price = Column(Float, nullable=True)
    net_profit = Column(Float, nullable=True)
    message = Column(Text, nullable=False)
    source = Column(String(24), default="bridge")  # bridge | diff | mt4_log | watchdog
    dedup_key = Column(String(128), unique=True, nullable=True)


class NotificationRecord(Base):
    """Persistent alert and notification log."""

    __tablename__ = "notifications"

    id = Column(Integer, primary_key=True, autoincrement=True)
    account_key = Column(String(128), nullable=False, index=True)
    category = Column(String(32), nullable=False)
    severity = Column(String(16), default="info")  # info | success | warning | critical
    title = Column(String(128), nullable=False)
    message = Column(Text, nullable=False)
    timestamp = Column(Integer, nullable=False, index=True)
    read = Column(Boolean, default=False)


class DashboardSettings(Base):
    """User-configurable risk thresholds, alerts, and display preferences."""

    __tablename__ = "dashboard_settings"

    id = Column(Integer, primary_key=True, default=1)
    daily_profit_target = Column(Float, default=200.0)
    daily_loss_limit = Column(Float, default=150.0)
    max_drawdown_pct = Column(Float, default=10.0)
    risk_per_trade_pct = Column(Float, default=1.0)
    max_open_positions_warn = Column(Integer, default=10)
    floating_loss_warn = Column(Float, default=100.0)
    refresh_interval_ms = Column(Integer, default=500)
    display_currency = Column(String(16), default="ACCOUNT")
    monitored_symbols_json = Column(Text, default="[]")
    magic_filter_json = Column(Text, default="[]")
    notify_trade_open = Column(Boolean, default=True)
    notify_trade_close = Column(Boolean, default=True)
    notify_risk_alerts = Column(Boolean, default=True)
    notify_connection = Column(Boolean, default=True)
    notify_browser = Column(Boolean, default=True)
