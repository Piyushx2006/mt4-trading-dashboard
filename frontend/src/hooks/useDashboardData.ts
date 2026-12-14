import { useCallback, useEffect, useRef, useState } from 'react';
import type { DashboardBundle, DetailedAnalytics } from '../types';
import { apiFetch, buildWsUrl, getBackendBaseUrl, getDashboardAccessKey, isRemoteHosted } from '../utils/api';

const EMPTY_BUNDLE: DashboardBundle = {
  connected: false,
  account: null,
  overview: {
    balance: 0,
    equity: 0,
    floating_pnl: 0,
    today_realized_pnl: 0,
    today_total_pnl: 0,
    total_profit: 0,
    total_loss: 0,
    current_drawdown_pct: 0,
    current_drawdown_abs: 0,
    max_drawdown_pct: 0,
    max_drawdown_abs: 0,
    free_margin: 0,
    used_margin: 0,
    margin_level: 0,
    open_positions_count: 0,
    total_trades: 0,
  },
  pnl_summary: {
    floating_pnl: 0,
    realized_pnl: 0,
    daily_pnl: 0,
    weekly_pnl: 0,
    monthly_pnl: 0,
    overall_pnl: 0,
    daily_return_pct: 0,
    overall_return_pct: 0,
  },
  open_positions: [],
  recent_trades: [],
  analytics: {
    total_trades: 0,
    winning_trades: 0,
    losing_trades: 0,
    breakeven_trades: 0,
    win_rate: 0,
    loss_rate: 0,
    profit_factor: 0,
    total_profit: 0,
    total_loss: 0,
    net_realized_pnl: 0,
    avg_winning_trade: 0,
    avg_losing_trade: 0,
    risk_reward_ratio: 0,
    largest_win: 0,
    largest_loss: 0,
    avg_duration_sec: 0,
    best_trading_day: null,
    worst_trading_day: null,
    consecutive_wins: 0,
    consecutive_losses: 0,
    current_streak_type: 'none',
    current_streak_count: 0,
    max_closed_drawdown_abs: 0,
    recovery_factor: 0,
  },
  equity_curve: [],
  ea_monitor: {
    ea_status: 'Unknown',
    ea_name: 'GOLD_MT4',
    connection_status: 'Disconnected',
    connected_account: null,
    chart_symbol: '',
    magic_numbers: [7799, 9977],
    last_activity_ts: null,
    last_trade_opened: null,
    last_trade_closed: null,
    last_order_modified: null,
    ea_open_positions: 0,
    ea_daily_pnl: 0,
    ea_total_pnl: 0,
    internal_strategy_note: 'Not exposed by EA',
  },
  activity_feed: [],
  symbols: [],
  risk: {
    daily_profit_target: 200,
    daily_loss_limit: 150,
    max_account_drawdown_pct: 10,
    current_drawdown_pct: 0,
    risk_per_trade_pct: 1,
    total_open_exposure: 0,
    total_open_lots: 0,
    consecutive_wins: 0,
    consecutive_losses: 0,
    largest_win: 0,
    largest_loss: 0,
    alerts: [],
  },
  notifications: [],
  unread_notifications: 0,
  settings: {
    daily_profit_target: 200,
    daily_loss_limit: 150,
    max_drawdown_pct: 10,
    risk_per_trade_pct: 1,
    max_open_positions_warn: 10,
    floating_loss_warn: 100,
    refresh_interval_ms: 500,
    display_currency: 'ACCOUNT',
    monitored_symbols: [],
    magic_filter: [],
    notify_trade_open: true,
    notify_trade_close: true,
    notify_risk_alerts: true,
    notify_connection: true,
    notify_browser: true,
  },
  server_utc: Math.floor(Date.now() / 1000),
};

export function useDashboardData() {
  const [bundle, setBundle] = useState<DashboardBundle>(EMPTY_BUNDLE);
  const [analytics, setAnalytics] = useState<DetailedAnalytics | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [authRequired, setAuthRequired] = useState(() => isRemoteHosted() && !getDashboardAccessKey());
  const [needsRemoteSetup, setNeedsRemoteSetup] = useState(() => isRemoteHosted() && !getBackendBaseUrl());
  const [authError, setAuthError] = useState<string | null>(null);
  const [reconnectNonce, setReconnectNonce] = useState(0);
  const seenNotifIds = useRef<Set<number>>(new Set());
  const firstNotifHydrate = useRef(true);

  const fetchState = useCallback(async () => {
    if (isRemoteHosted() && !getBackendBaseUrl()) {
      setNeedsRemoteSetup(true);
      setLoading(false);
      return;
    }
    if (isRemoteHosted() && !getDashboardAccessKey()) {
      setAuthRequired(true);
      setLoading(false);
      return;
    }
    setNeedsRemoteSetup(false);
    try {
      const res = await apiFetch('/api/v1/dashboard/state');
      if (res.status === 401) {
        setAuthRequired(true);
        setAuthError(getDashboardAccessKey() ? 'Invalid Dashboard Access Key.' : null);
        return;
      }
      if (res.ok) {
        const data: DashboardBundle = await res.json();
        setAuthRequired(false);
        setAuthError(null);
        setBundle(data);
      }
    } catch {
      if (isRemoteHosted()) {
        if (!getBackendBaseUrl()) {
          setNeedsRemoteSetup(true);
        } else {
          setAuthError('Cannot reach backend server. Ensure MT4, backend, and your HTTPS tunnel are running (or click "Change server URL").');
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchAnalytics = useCallback(async () => {
    if (isRemoteHosted() && (!getBackendBaseUrl() || !getDashboardAccessKey())) return;
    try {
      const res = await apiFetch('/api/v1/analytics');
      if (res.ok) {
        setAnalytics(await res.json());
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetchState();
    fetchAnalytics();
  }, [fetchState, fetchAnalytics, reconnectNonce]);

  // Trigger browser notifications only for genuinely new notifications
  useEffect(() => {
    const items = bundle.notifications || [];
    if (firstNotifHydrate.current) {
      items.forEach((n) => seenNotifIds.current.add(n.id));
      firstNotifHydrate.current = false;
      return;
    }
    if (!bundle.settings.notify_browser || typeof Notification === 'undefined') {
      items.forEach((n) => seenNotifIds.current.add(n.id));
      return;
    }
    for (const n of items) {
      if (!seenNotifIds.current.has(n.id)) {
        seenNotifIds.current.add(n.id);
        if (!n.read && Notification.permission === 'granted') {
          new Notification(n.title, { body: n.message });
        }
      }
    }
  }, [bundle.notifications, bundle.settings.notify_browser]);

  useEffect(() => {
    if (isRemoteHosted() && (!getBackendBaseUrl() || !getDashboardAccessKey())) return;

    let ws: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let closed = false;

    const connect = () => {
      if (closed) return;
      const url = buildWsUrl('/ws/live');
      ws = new WebSocket(url);

      ws.onopen = () => {
        setWsConnected(true);
        setAuthRequired(false);
        setAuthError(null);
        pingTimer = window.setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send('ping');
          }
        }, 15000);
      };

      ws.onmessage = (ev) => {
        if (ev.data === 'pong') return;
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'state_update' && msg.data) {
            setBundle(msg.data);
            setLoading(false);
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = (ev) => {
        setWsConnected(false);
        if (pingTimer) window.clearInterval(pingTimer);
        if (ev.code === 4401) {
          setAuthRequired(true);
          setAuthError(getDashboardAccessKey() ? 'Invalid Dashboard Access Key.' : null);
          return;
        }
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 2000);
        }
      };

      ws.onerror = () => {
        ws?.close();
      };
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (pingTimer) window.clearInterval(pingTimer);
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.close();
      }
    };
  }, [reconnectNonce]);

  const triggerReconnect = useCallback(() => {
    setReconnectNonce((n) => n + 1);
  }, []);

  return {
    bundle,
    analytics,
    wsConnected,
    loading,
    authRequired,
    needsRemoteSetup,
    authError,
    triggerReconnect,
    refreshState: fetchState,
    refreshAnalytics: fetchAnalytics,
  };
}
