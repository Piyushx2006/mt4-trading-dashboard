import React from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Bot,
  Layers,
  ShieldAlert,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type { DashboardBundle, NavTab } from '../types';
import {
  formatDuration,
  formatMoney,
  formatPeriodLabel,
  formatPrice,
  formatTimeOnly,
  pnlColorClass,
} from '../utils/format';
import { EquityChart } from './EquityChart';

interface OverviewViewProps {
  bundle: DashboardBundle;
  onNavigate: (tab: NavTab) => void;
}

const RingStat: React.FC<{ label: string; value: string; pct: number; color: string }> = ({
  label,
  value,
  pct,
  color,
}) => {
  const clamped = Math.max(0, Math.min(100, pct));
  const r = 30;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;

  return (
    <div className="flex flex-col items-center justify-center p-2">
      <div className="relative w-20 h-20 flex items-center justify-center">
        <svg className="w-20 h-20 -rotate-90" viewBox="0 0 72 72">
          <circle cx="36" cy="36" r={r} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="5" />
          <circle
            cx="36"
            cy="36"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
          />
        </svg>
        <span className="absolute text-xs font-bold font-mono-num text-white">{value}</span>
      </div>
      <span className="text-[11px] text-slate-400 mt-1.5 text-center">{label}</span>
    </div>
  );
};

export const OverviewView: React.FC<OverviewViewProps> = ({ bundle, onNavigate }) => {
  const { account, overview, pnl_summary, open_positions, recent_trades, analytics, equity_curve, ea_monitor, activity_feed } = bundle;
  const currency = account?.currency || 'USD';

  return (
    <div className="space-y-4">
      {/* Banner when MT4 is not yet connected */}
      {!bundle.connected && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0" />
            <div>
              <div className="text-sm font-semibold text-amber-200">Waiting for Live MT4 Terminal Connection</div>
              <div className="text-xs text-amber-300/80">
                Attach <code className="px-1 py-0.5 rounded bg-black/30">MT4_Dashboard_Bridge</code> to any chart in MetaTrader 4. All metrics below reflect real MT4 data only (zero simulated data).
              </div>
            </div>
          </div>
          <button
            onClick={() => onNavigate('settings')}
            className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/30 text-xs font-medium text-amber-200 transition-colors"
          >
            Bridge Setup Guide
          </button>
        </div>
      )}

      {/* Primary 5 Institutional KPI Cards (matching reference terminal) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-3">
        <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Account Balance</span>
            <Wallet className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-bold font-mono-num text-white mt-2">
            {formatMoney(overview.balance, currency)}
          </div>
          <div className="text-[11px] text-slate-400 mt-1 flex items-center gap-1">
            <span>Closed-trade capital</span>
          </div>
        </div>

        <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Current Equity</span>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-bold font-mono-num text-white mt-2">
            {formatMoney(overview.equity, currency)}
          </div>
          <div className={`text-[11px] font-mono-num mt-1 ${pnlColorClass(pnl_summary.overall_return_pct)}`}>
            {pnl_summary.overall_return_pct >= 0 ? '+' : ''}
            {pnl_summary.overall_return_pct.toFixed(2)}% overall
          </div>
        </div>

        <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Floating P&amp;L</span>
            <Activity className={`w-4 h-4 ${overview.floating_pnl >= 0 ? 'text-emerald-400' : 'text-rose-400'}`} />
          </div>
          <div className={`text-2xl font-bold font-mono-num mt-2 ${pnlColorClass(overview.floating_pnl)}`}>
            {formatMoney(overview.floating_pnl, currency, { signed: true })}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">
            {overview.open_positions_count} open position{overview.open_positions_count === 1 ? '' : 's'}
          </div>
        </div>

        <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Today&apos;s Total P&amp;L</span>
            {overview.today_total_pnl >= 0 ? (
              <ArrowUpRight className="w-4 h-4 text-emerald-400" />
            ) : (
              <ArrowDownRight className="w-4 h-4 text-rose-400" />
            )}
          </div>
          <div className={`text-2xl font-bold font-mono-num mt-2 ${pnlColorClass(overview.today_total_pnl)}`}>
            {formatMoney(overview.today_total_pnl, currency, { signed: true })}
          </div>
          <div className="text-[11px] text-slate-400 font-mono-num mt-1">
            Realized: {formatMoney(overview.today_realized_pnl, currency, { signed: true })}
          </div>
        </div>

        <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Current Drawdown</span>
            <TrendingDown className="w-4 h-4 text-rose-400" />
          </div>
          <div className={`text-2xl font-bold font-mono-num mt-2 ${overview.current_drawdown_pct > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
            {overview.current_drawdown_pct.toFixed(2)}%
          </div>
          <div className="text-[11px] text-slate-400 font-mono-num mt-1">
            Max DD: {overview.max_drawdown_pct.toFixed(2)}% ({formatMoney(overview.max_drawdown_abs, currency)})
          </div>
        </div>
      </div>

      {/* Remaining Account Overview Metrics Strip (all 14 cards covered) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
        <div className="rounded-xl bg-[#0d131d] border border-white/[0.06] px-3.5 py-2.5">
          <div className="text-[11px] text-slate-400">Today&apos;s Realized</div>
          <div className={`text-sm font-semibold font-mono-num mt-0.5 ${pnlColorClass(overview.today_realized_pnl)}`}>
            {formatMoney(overview.today_realized_pnl, currency, { signed: true })}
          </div>
        </div>
        <div className="rounded-xl bg-[#0d131d] border border-white/[0.06] px-3.5 py-2.5">
          <div className="text-[11px] text-slate-400">Total Profit</div>
          <div className="text-sm font-semibold font-mono-num text-emerald-400 mt-0.5">
            {formatMoney(overview.total_profit, currency, { signed: true })}
          </div>
        </div>
        <div className="rounded-xl bg-[#0d131d] border border-white/[0.06] px-3.5 py-2.5">
          <div className="text-[11px] text-slate-400">Total Loss</div>
          <div className="text-sm font-semibold font-mono-num text-rose-400 mt-0.5">
            {formatMoney(overview.total_loss, currency)}
          </div>
        </div>
        <div className="rounded-xl bg-[#0d131d] border border-white/[0.06] px-3.5 py-2.5">
          <div className="text-[11px] text-slate-400">Free Margin</div>
          <div className="text-sm font-semibold font-mono-num text-slate-100 mt-0.5">
            {formatMoney(overview.free_margin, currency)}
          </div>
        </div>
        <div className="rounded-xl bg-[#0d131d] border border-white/[0.06] px-3.5 py-2.5">
          <div className="text-[11px] text-slate-400">Used Margin</div>
          <div className="text-sm font-semibold font-mono-num text-slate-100 mt-0.5">
            {formatMoney(overview.used_margin, currency)}
          </div>
        </div>
        <div className="rounded-xl bg-[#0d131d] border border-white/[0.06] px-3.5 py-2.5">
          <div className="text-[11px] text-slate-400">Margin Level</div>
          <div className="text-sm font-semibold font-mono-num text-sky-300 mt-0.5">
            {overview.margin_level > 0 ? `${overview.margin_level.toFixed(1)}%` : '—'}
          </div>
        </div>
        <div className="rounded-xl bg-[#0d131d] border border-white/[0.06] px-3.5 py-2.5">
          <div className="text-[11px] text-slate-400">Total Trades</div>
          <div className="text-sm font-semibold font-mono-num text-slate-100 mt-0.5">
            {overview.total_trades}
          </div>
        </div>
      </div>

      {/* Main Chart + Right EA Monitor & Account Stats */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        <div className="xl:col-span-8 rounded-xl bg-[#0f1520] border border-white/[0.07] p-4">
          <EquityChart points={equity_curve} height={270} currency={currency} />
        </div>

        <div className="xl:col-span-4 flex flex-col gap-4">
          {/* EA Monitor Card */}
          <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Bot className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-semibold text-white">EA Monitor</h3>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                  ea_monitor.ea_status === 'Running'
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    : ea_monitor.ea_status === 'Stopped'
                    ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                    : 'bg-slate-500/15 text-slate-300 border-slate-500/30'
                }`}
              >
                {ea_monitor.ea_status}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg bg-[#090d14] border border-white/[0.05] p-2.5">
                <div className="text-slate-400 text-[11px]">EA / Magic Numbers</div>
                <div className="font-mono-num text-white font-semibold mt-1">
                  {ea_monitor.ea_name}
                </div>
                <div className="font-mono-num text-[11px] text-emerald-400 mt-0.5">
                  {ea_monitor.magic_numbers.length ? ea_monitor.magic_numbers.join(', ') : '—'}
                </div>
              </div>
              <div className="rounded-lg bg-[#090d14] border border-white/[0.05] p-2.5">
                <div className="text-slate-400 text-[11px]">Chart &amp; Activity</div>
                <div className="font-mono-num text-white font-semibold mt-1">
                  {ea_monitor.chart_symbol || '—'} {formatPeriodLabel(ea_monitor.chart_period)}
                </div>
                <div className="font-mono-num text-[11px] text-slate-400 mt-0.5">
                  Last: {formatTimeOnly(ea_monitor.last_activity_ts)}
                </div>
              </div>
            </div>

            <div className="mt-3 flex items-center justify-between text-xs pt-2.5 border-t border-white/[0.06]">
              <span className="text-slate-400">EA Today / Total P&amp;L</span>
              <span className="font-mono-num font-semibold">
                <span className={pnlColorClass(ea_monitor.ea_daily_pnl)}>
                  {formatMoney(ea_monitor.ea_daily_pnl, currency, { signed: true })}
                </span>
                <span className="text-slate-500 mx-1">/</span>
                <span className={pnlColorClass(ea_monitor.ea_total_pnl)}>
                  {formatMoney(ea_monitor.ea_total_pnl, currency, { signed: true })}
                </span>
              </span>
            </div>
          </div>

          {/* Account Stats Card */}
          <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4 flex-1">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-semibold text-white">Account Stats</h3>
              <button
                onClick={() => onNavigate('analytics')}
                className="text-[11px] text-emerald-400 hover:text-emerald-300"
              >
                Full Analytics →
              </button>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-white/[0.05]">
                <span className="text-slate-400">Total Profit</span>
                <span className="font-mono-num font-semibold text-emerald-400">
                  {formatMoney(analytics.total_profit, currency, { signed: true })}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-white/[0.05]">
                <span className="text-slate-400">Total Loss</span>
                <span className="font-mono-num font-semibold text-rose-400">
                  {formatMoney(analytics.total_loss, currency)}
                </span>
              </div>
              <div className="flex justify-between py-1 border-b border-white/[0.05]">
                <span className="text-slate-400">Win Rate</span>
                <span className="font-mono-num font-semibold text-white">{analytics.win_rate.toFixed(1)}%</span>
              </div>
              <div className="flex justify-between py-1 border-b border-white/[0.05]">
                <span className="text-slate-400">Profit Factor</span>
                <span className="font-mono-num font-semibold text-white">{analytics.profit_factor.toFixed(2)}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-slate-400">Total Closed Trades</span>
                <span className="font-mono-num font-semibold text-white">{analytics.total_trades}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Live Open Positions Table */}
      <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2.5">
            <Layers className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-semibold text-white">Live Positions</h3>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
              {open_positions.length} Open
            </span>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="text-slate-400">
              Total Floating P&amp;L:{' '}
              <strong className={`font-mono-num ${pnlColorClass(overview.floating_pnl)}`}>
                {formatMoney(overview.floating_pnl, currency, { signed: true })}
              </strong>
            </span>
            <button
              onClick={() => onNavigate('positions')}
              className="text-emerald-400 hover:text-emerald-300 font-medium"
            >
              Expand Table →
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="text-slate-400 border-b border-white/[0.06]">
                <th className="py-2 pr-3 font-medium">Ticket</th>
                <th className="py-2 pr-3 font-medium">Symbol</th>
                <th className="py-2 pr-3 font-medium">Type</th>
                <th className="py-2 pr-3 font-medium text-right">Lots</th>
                <th className="py-2 pr-3 font-medium text-right">Entry</th>
                <th className="py-2 pr-3 font-medium text-right">Current</th>
                <th className="py-2 pr-3 font-medium text-right">SL</th>
                <th className="py-2 pr-3 font-medium text-right">TP</th>
                <th className="py-2 pr-3 font-medium text-right">Net P&amp;L</th>
                <th className="py-2 pr-3 font-medium text-right">Open Time</th>
                <th className="py-2 font-medium text-right">Duration</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {open_positions.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-6 text-center text-slate-500">
                    No active open positions in MT4 terminal.
                  </td>
                </tr>
              ) : (
                open_positions.slice(0, 8).map((p) => (
                  <tr
                    key={p.ticket}
                    className={`hover:bg-white/[0.02] ${
                      p.net_profit > 0
                        ? 'bg-emerald-500/[0.03]'
                        : p.net_profit < 0
                        ? 'bg-rose-500/[0.03]'
                        : ''
                    }`}
                  >
                    <td className="py-2.5 pr-3 font-mono-num text-slate-300">#{p.ticket}</td>
                    <td className="py-2.5 pr-3 font-semibold text-white">{p.symbol}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          p.order_type === 'BUY'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                        }`}
                      >
                        {p.order_type}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono-num">{p.lots.toFixed(2)}</td>
                    <td className="py-2.5 pr-3 text-right font-mono-num text-slate-300">{formatPrice(p.open_price, p.digits)}</td>
                    <td className="py-2.5 pr-3 text-right font-mono-num text-white">{formatPrice(p.current_price, p.digits)}</td>
                    <td className="py-2.5 pr-3 text-right font-mono-num text-slate-400">{formatPrice(p.sl, p.digits)}</td>
                    <td className="py-2.5 pr-3 text-right font-mono-num text-slate-400">{formatPrice(p.tp, p.digits)}</td>
                    <td className={`py-2.5 pr-3 text-right font-mono-num font-semibold ${pnlColorClass(p.net_profit)}`}>
                      {formatMoney(p.net_profit, currency, { signed: true })}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono-num text-slate-400">{formatTimeOnly(p.open_time)}</td>
                    <td className="py-2.5 text-right font-mono-num text-slate-300">{formatDuration(p.duration_sec)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bottom Row: Recent Trades | Performance Overview | Activity Feed */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-4 rounded-xl bg-[#0f1520] border border-white/[0.07] p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-white">Recent Trades</h3>
            <button onClick={() => onNavigate('history')} className="text-[11px] text-emerald-400 hover:text-emerald-300">
              View All →
            </button>
          </div>
          <div className="space-y-2">
            {recent_trades.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">No closed trades synced yet.</p>
            ) : (
              recent_trades.slice(0, 5).map((t) => (
                <div
                  key={t.ticket}
                  className="flex items-center justify-between text-xs py-1.5 border-b border-white/[0.04] last:border-0"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-slate-100">{t.symbol}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                        t.order_type === 'BUY' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {t.order_type}
                    </span>
                    <span className="font-mono-num text-slate-400">{t.lots.toFixed(2)}</span>
                  </div>
                  <div className="text-right">
                    <div className={`font-mono-num font-semibold ${pnlColorClass(t.net_profit)}`}>
                      {formatMoney(t.net_profit, currency, { signed: true })}
                    </div>
                    <div className="text-[10px] font-mono-num text-slate-500">{formatTimeOnly(t.close_time)}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="lg:col-span-4 rounded-xl bg-[#0f1520] border border-white/[0.07] p-4">
          <h3 className="text-sm font-semibold text-white mb-2">Performance Overview</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4 gap-1">
            <RingStat
              label="Win Rate"
              value={`${analytics.win_rate.toFixed(1)}%`}
              pct={analytics.win_rate}
              color="#10b981"
            />
            <RingStat
              label="Profit Factor"
              value={analytics.profit_factor.toFixed(2)}
              pct={Math.min(100, analytics.profit_factor * 30)}
              color="#38bdf8"
            />
            <RingStat
              label="Total Profit"
              value={formatMoney(analytics.total_profit, currency, { decimals: 0 })}
              pct={100}
              color="#10b981"
            />
            <RingStat
              label="Total Loss"
              value={formatMoney(Math.abs(analytics.total_loss), currency, { decimals: 0 })}
              pct={
                analytics.total_profit > 0
                  ? Math.min(100, (Math.abs(analytics.total_loss) / analytics.total_profit) * 100)
                  : 0
              }
              color="#ef4444"
            />
          </div>
        </div>

        <div className="lg:col-span-4 rounded-xl bg-[#0f1520] border border-white/[0.07] p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-white">Activity Feed</h3>
            <button onClick={() => onNavigate('ea-monitor')} className="text-[11px] text-emerald-400 hover:text-emerald-300">
              EA Monitor →
            </button>
          </div>
          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            {activity_feed.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">No MT4 events recorded yet.</p>
            ) : (
              activity_feed.slice(0, 8).map((ev) => (
                <div key={ev.id} className="flex items-start gap-2 text-xs py-1 border-b border-white/[0.04] last:border-0">
                  <span
                    className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${
                      ev.severity === 'success'
                        ? 'bg-emerald-400'
                        : ev.severity === 'error'
                        ? 'bg-rose-500'
                        : ev.severity === 'warning'
                        ? 'bg-amber-400'
                        : 'bg-sky-400'
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-slate-200 leading-snug break-words">{ev.message}</div>
                    <div className="text-[10px] font-mono-num text-slate-500 mt-0.5">
                      {formatTimeOnly(ev.timestamp)} · {ev.source}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
