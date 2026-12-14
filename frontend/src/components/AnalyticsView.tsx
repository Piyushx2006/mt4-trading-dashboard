import React, { useEffect, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import type { DashboardBundle, DetailedAnalytics } from '../types';
import { formatDuration, formatMoney, pnlColorClass } from '../utils/format';
import { EquityChart } from './EquityChart';

interface AnalyticsViewProps {
  bundle: DashboardBundle;
  analytics: DetailedAnalytics | null;
  onRefreshAnalytics: () => void;
}

const PeriodBars: React.FC<{
  title: string;
  rows: Array<{ period: string; trades: number; win_rate: number; net_pnl: number }>;
  currency: string;
}> = ({ title, rows, currency }) => {
  const maxAbs = Math.max(1, ...rows.map((r) => Math.abs(r.net_pnl)));
  return (
    <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4">
      <h3 className="text-sm font-semibold text-white mb-3">{title}</h3>
      {rows.length === 0 ? (
        <p className="text-xs text-slate-500 py-6 text-center">No closed trades recorded yet.</p>
      ) : (
        <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
          {rows.slice(-14).map((r) => {
            const pct = Math.min(100, (Math.abs(r.net_pnl) / maxAbs) * 100);
            return (
              <div key={r.period} className="text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="font-mono-num text-slate-300">{r.period}</span>
                  <span className="flex items-center gap-3">
                    <span className="text-slate-500">
                      {r.trades}t · {r.win_rate.toFixed(0)}% WR
                    </span>
                    <span className={`font-mono-num font-semibold ${pnlColorClass(r.net_pnl)}`}>
                      {formatMoney(r.net_pnl, currency, { signed: true })}
                    </span>
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-white/[0.05] overflow-hidden">
                  <div
                    className={`h-full rounded-full ${r.net_pnl >= 0 ? 'bg-emerald-500' : 'bg-rose-500'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ bundle, analytics, onRefreshAnalytics }) => {
  const [periodTab, setPeriodTab] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const currency = bundle.account?.currency || 'USD';
  const s = analytics?.summary || bundle.analytics;
  const pnl = bundle.pnl_summary;

  useEffect(() => {
    onRefreshAnalytics();
  }, [bundle.overview.total_trades, onRefreshAnalytics]);

  const metricCards = [
    { label: 'Win Rate', value: `${s.win_rate.toFixed(2)}%`, cls: 'text-emerald-400' },
    { label: 'Loss Rate', value: `${s.loss_rate.toFixed(2)}%`, cls: 'text-rose-400' },
    { label: 'Profit Factor', value: s.profit_factor.toFixed(2), cls: 'text-sky-300' },
    { label: 'Risk-to-Reward', value: `1 : ${s.risk_reward_ratio.toFixed(2)}`, cls: 'text-white' },
    { label: 'Avg Winning Trade', value: formatMoney(s.avg_winning_trade, currency, { signed: true }), cls: 'text-emerald-400' },
    { label: 'Avg Losing Trade', value: formatMoney(s.avg_losing_trade, currency), cls: 'text-rose-400' },
    { label: 'Total Wins / Losses', value: `${s.winning_trades} / ${s.losing_trades}`, cls: 'text-white' },
    { label: 'Largest Win', value: formatMoney(s.largest_win, currency, { signed: true }), cls: 'text-emerald-400' },
    { label: 'Largest Loss', value: formatMoney(s.largest_loss, currency), cls: 'text-rose-400' },
    { label: 'Avg Trade Duration', value: formatDuration(s.avg_duration_sec), cls: 'text-white' },
    {
      label: 'Best Trading Day',
      value: s.best_trading_day ? `${s.best_trading_day.date} (${formatMoney(s.best_trading_day.pnl, currency, { signed: true })})` : '—',
      cls: 'text-emerald-400',
    },
    {
      label: 'Worst Trading Day',
      value: s.worst_trading_day ? `${s.worst_trading_day.date} (${formatMoney(s.worst_trading_day.pnl, currency)})` : '—',
      cls: 'text-rose-400',
    },
    { label: 'Consecutive Wins', value: String(s.consecutive_wins), cls: 'text-emerald-400' },
    { label: 'Consecutive Losses', value: String(s.consecutive_losses), cls: 'text-rose-400' },
    { label: 'Max Drawdown', value: `${bundle.overview.max_drawdown_pct.toFixed(2)}%`, cls: 'text-rose-400' },
    { label: 'Recovery Factor', value: s.recovery_factor.toFixed(2), cls: 'text-sky-300' },
  ];

  const periodRows =
    periodTab === 'daily'
      ? analytics?.daily_performance || []
      : periodTab === 'weekly'
      ? analytics?.weekly_performance || []
      : analytics?.monthly_performance || [];

  return (
    <div className="space-y-4">
      {/* Live P&L Monitor Strip */}
      <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4">
        <div className="flex items-center gap-2 mb-3">
          <BarChart3 className="w-5 h-5 text-emerald-400" />
          <h2 className="text-base font-semibold text-white">Live P&amp;L Monitor &amp; Performance Analytics</h2>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5 text-xs">
          {[
            { label: 'Floating P&L', val: formatMoney(pnl.floating_pnl, currency, { signed: true }), raw: pnl.floating_pnl },
            { label: 'Realized P&L', val: formatMoney(pnl.realized_pnl, currency, { signed: true }), raw: pnl.realized_pnl },
            { label: 'Daily P&L', val: formatMoney(pnl.daily_pnl, currency, { signed: true }), raw: pnl.daily_pnl },
            { label: 'Weekly P&L', val: formatMoney(pnl.weekly_pnl, currency, { signed: true }), raw: pnl.weekly_pnl },
            { label: 'Monthly P&L', val: formatMoney(pnl.monthly_pnl, currency, { signed: true }), raw: pnl.monthly_pnl },
            { label: 'Overall P&L', val: formatMoney(pnl.overall_pnl, currency, { signed: true }), raw: pnl.overall_pnl },
            { label: 'Daily Return %', val: `${pnl.daily_return_pct >= 0 ? '+' : ''}${pnl.daily_return_pct.toFixed(2)}%`, raw: pnl.daily_return_pct },
            { label: 'Overall Return %', val: `${pnl.overall_return_pct >= 0 ? '+' : ''}${pnl.overall_return_pct.toFixed(2)}%`, raw: pnl.overall_return_pct },
          ].map((item) => (
            <div key={item.label} className="rounded-lg bg-[#090d14] border border-white/[0.06] p-3">
              <div className="text-[11px] text-slate-400">{item.label}</div>
              <div className={`text-sm font-bold font-mono-num mt-1 ${pnlColorClass(item.raw)}`}>{item.val}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Interactive Equity / Balance / Floating / Drawdown Chart */}
      <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4">
        <EquityChart points={analytics?.curves || bundle.equity_curve} height={310} currency={currency} />
      </div>

      {/* 16 Institutional Analytics Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {metricCards.map((m) => (
          <div key={m.label} className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-3.5">
            <div className="text-[11px] text-slate-400">{m.label}</div>
            <div className={`text-sm font-bold font-mono-num mt-1 truncate ${m.cls}`}>{m.value}</div>
          </div>
        ))}
      </div>

      {/* Period Performance + BUY vs SELL + Symbol + Hourly */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-2">
          <div className="flex items-center gap-1 bg-[#0f1520] p-1 rounded-lg border border-white/[0.07] w-fit text-xs">
            {(['daily', 'weekly', 'monthly'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setPeriodTab(t)}
                className={`px-3 py-1 rounded-md capitalize ${
                  periodTab === t
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          <PeriodBars
            title={`${periodTab.charAt(0).toUpperCase() + periodTab.slice(1)} Performance`}
            rows={periodRows}
            currency={currency}
          />
        </div>

        <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4">
          <h3 className="text-sm font-semibold text-white mb-3">BUY vs SELL &amp; Win/Loss Breakdown</h3>
          <div className="grid grid-cols-2 gap-3 mb-4">
            {(analytics?.direction_performance || []).map((d) => (
              <div key={d.direction} className="rounded-lg bg-[#090d14] border border-white/[0.06] p-3">
                <div className="flex items-center justify-between">
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                      d.direction === 'BUY' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                    }`}
                  >
                    {d.direction}
                  </span>
                  <span className="text-xs font-mono-num text-slate-400">{d.trades} trades</span>
                </div>
                <div className={`text-base font-bold font-mono-num mt-2 ${pnlColorClass(d.net_pnl)}`}>
                  {formatMoney(d.net_pnl, currency, { signed: true })}
                </div>
                <div className="text-[11px] text-slate-400 mt-1 font-mono-num">
                  Win Rate: {d.win_rate.toFixed(1)}% · Lots: {d.lots.toFixed(2)}
                </div>
              </div>
            ))}
          </div>

          <h4 className="text-xs font-semibold text-slate-300 mb-2">Hour-Wise Trading Performance (UTC Open Hour)</h4>
          <div className="grid grid-cols-6 sm:grid-cols-8 gap-1.5">
            {(analytics?.hourly_performance || []).map((h) => (
              <div
                key={h.hour}
                title={`${h.label}: ${h.trades} trades, ${formatMoney(h.net_pnl, currency, { signed: true })}`}
                className={`rounded p-1.5 text-center border text-[10px] font-mono-num ${
                  h.trades === 0
                    ? 'bg-[#090d14] border-white/[0.04] text-slate-600'
                    : h.net_pnl >= 0
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                    : 'bg-rose-500/15 border-rose-500/30 text-rose-300'
                }`}
              >
                <div>{h.label.slice(0, 2)}h</div>
                <div className="font-semibold">{h.trades > 0 ? h.trades : '·'}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
