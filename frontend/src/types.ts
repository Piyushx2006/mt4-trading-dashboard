export type NavTab =
  | 'overview'
  | 'positions'
  | 'history'
  | 'analytics'
  | 'ea-monitor'
  | 'risk'
  | 'symbols'
  | 'notifications'
  | 'settings';

export interface AccountInfo {
  account_masked: string;
  account_name: string;
  broker: string;
  server: string;
  currency: string;
  leverage: number;
  is_demo: boolean;
  trade_allowed: boolean;
  terminal_connected: boolean;
  bridge_connected: boolean;
  transport_mode: string;
  terminal_build: number;
  ping_ms: number;
  experts_enabled: boolean;
  last_sync_utc: number;
  server_time: number;
  pending_orders: number;
}

export interface OverviewMetrics {
  balance: number;
  equity: number;
  floating_pnl: number;
  today_realized_pnl: number;
  today_total_pnl: number;
  total_profit: number;
  total_loss: number;
  current_drawdown_pct: number;
  current_drawdown_abs: number;
  max_drawdown_pct: number;
  max_drawdown_abs: number;
  free_margin: number;
  used_margin: number;
  margin_level: number;
  open_positions_count: number;
  total_trades: number;
}

export interface PnlSummary {
  floating_pnl: number;
  realized_pnl: number;
  daily_pnl: number;
  weekly_pnl: number;
  monthly_pnl: number;
  overall_pnl: number;
  daily_return_pct: number;
  overall_return_pct: number;
}

export interface OpenPosition {
  ticket: number;
  symbol: string;
  order_type: 'BUY' | 'SELL';
  lots: number;
  open_price: number;
  current_price: number;
  sl: number;
  tp: number;
  profit: number;
  swap: number;
  commission: number;
  net_profit: number;
  open_time: number;
  duration_sec: number;
  magic: number;
  ea_label: string;
  comment: string;
  digits: number;
  contract_size: number;
}

export interface ClosedTrade {
  ticket: number;
  symbol: string;
  order_type: 'BUY' | 'SELL';
  lots: number;
  open_price: number;
  close_price: number;
  sl: number;
  tp: number;
  profit: number;
  swap: number;
  commission: number;
  net_profit: number;
  open_time: number;
  close_time: number;
  duration_sec: number;
  magic: number;
  ea_label: string;
  comment: string;
  digits: number;
  is_partial: boolean;
}

export interface TradeStats {
  total_trades: number;
  winning_trades: number;
  losing_trades: number;
  breakeven_trades: number;
  win_rate: number;
  loss_rate: number;
  profit_factor: number;
  total_profit: number;
  total_loss: number;
  net_realized_pnl: number;
  avg_winning_trade: number;
  avg_losing_trade: number;
  risk_reward_ratio: number;
  largest_win: number;
  largest_loss: number;
  avg_duration_sec: number;
  best_trading_day: { date: string; pnl: number } | null;
  worst_trading_day: { date: string; pnl: number } | null;
  consecutive_wins: number;
  consecutive_losses: number;
  current_streak_type: string;
  current_streak_count: number;
  max_closed_drawdown_abs: number;
  recovery_factor: number;
}

export interface EquityPoint {
  timestamp: number;
  balance: number;
  equity: number;
  floating_pnl: number;
  drawdown_pct: number;
  drawdown_abs?: number;
}

export interface EaMonitorInfo {
  ea_status: 'Running' | 'Stopped' | 'Unknown';
  ea_name: string;
  connection_status: string;
  connected_account: string | null;
  chart_symbol: string;
  chart_period?: number;
  magic_numbers: number[];
  last_activity_ts: number | null;
  last_trade_opened: number | null;
  last_trade_closed: number | null;
  last_order_modified: number | null;
  ea_open_positions: number;
  ea_daily_pnl: number;
  ea_total_pnl: number;
  internal_strategy_note: string;
}

export interface ActivityEvent {
  id: number;
  event_type: string;
  severity: 'info' | 'success' | 'warning' | 'error';
  timestamp: number;
  symbol: string;
  ticket: number | null;
  magic: number | null;
  order_type: string;
  lots: number | null;
  price: number | null;
  net_profit: number | null;
  message: string;
  source: string;
}

export interface SymbolRow {
  symbol: string;
  open_positions: number;
  open_lots: number;
  floating_pnl: number;
  realized_pnl: number;
  net_pnl: number;
  total_trades: number;
  winning_trades: number;
  win_rate: number;
}

export interface RiskAlert {
  id: string;
  severity: 'info' | 'success' | 'warning' | 'critical';
  title: string;
  detail: string;
}

export interface RiskSummary {
  daily_profit_target: number;
  daily_loss_limit: number;
  max_account_drawdown_pct: number;
  current_drawdown_pct: number;
  risk_per_trade_pct: number;
  total_open_exposure: number;
  total_open_lots: number;
  consecutive_wins: number;
  consecutive_losses: number;
  largest_win: number;
  largest_loss: number;
  alerts: RiskAlert[];
}

export interface NotificationItem {
  id: number;
  category: string;
  severity: string;
  title: string;
  message: string;
  timestamp: number;
  read: boolean;
}

export interface DashboardSettings {
  daily_profit_target: number;
  daily_loss_limit: number;
  max_drawdown_pct: number;
  risk_per_trade_pct: number;
  max_open_positions_warn: number;
  floating_loss_warn: number;
  refresh_interval_ms: number;
  display_currency: string;
  monitored_symbols: string[];
  magic_filter: number[];
  notify_trade_open: boolean;
  notify_trade_close: boolean;
  notify_risk_alerts: boolean;
  notify_connection: boolean;
  notify_browser: boolean;
}

export interface DashboardBundle {
  connected: boolean;
  account: AccountInfo | null;
  overview: OverviewMetrics;
  pnl_summary: PnlSummary;
  open_positions: OpenPosition[];
  recent_trades: ClosedTrade[];
  analytics: TradeStats;
  equity_curve: EquityPoint[];
  ea_monitor: EaMonitorInfo;
  activity_feed: ActivityEvent[];
  symbols: SymbolRow[];
  risk: RiskSummary;
  notifications: NotificationItem[];
  unread_notifications: number;
  settings: DashboardSettings;
  server_utc: number;
}

export interface DetailedAnalytics {
  summary: TradeStats;
  daily_performance: Array<{ period: string; trades: number; wins: number; win_rate: number; net_pnl: number; cumulative_pnl: number }>;
  weekly_performance: Array<{ period: string; trades: number; wins: number; win_rate: number; net_pnl: number; cumulative_pnl: number }>;
  monthly_performance: Array<{ period: string; trades: number; wins: number; win_rate: number; net_pnl: number; cumulative_pnl: number }>;
  symbol_performance: Array<{ symbol: string; trades: number; wins: number; win_rate: number; net_pnl: number; lots: number }>;
  direction_performance: Array<{ direction: string; trades: number; wins: number; win_rate: number; net_pnl: number; lots: number }>;
  hourly_performance: Array<{ hour: number; label: string; trades: number; wins: number; win_rate: number; net_pnl: number }>;
  curves: EquityPoint[];
}
