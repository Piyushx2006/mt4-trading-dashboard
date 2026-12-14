import React from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import type { DashboardBundle } from '../types';
import { formatMoney, pnlColorClass } from '../utils/format';

interface RiskViewProps {
  bundle: DashboardBundle;
  onOpenSettings: () => void;
}

export const RiskView: React.FC<RiskViewProps> = ({ bundle, onOpenSettings }) => {
  const { risk, overview, account } = bundle;
  const currency = account?.currency || 'USD';

  const dailyLossUsed = Math.max(0, -overview.today_total_pnl);
  const dailyLossPct = risk.daily_loss_limit > 0 ? Math.min(100, (dailyLossUsed / risk.daily_loss_limit) * 100) : 0;
  const dailyProfitPct =
    risk.daily_profit_target > 0
      ? Math.min(100, Math.max(0, (overview.today_total_pnl / risk.daily_profit_target) * 100))
      : 0;
  const ddPctOfLimit =
    risk.max_account_drawdown_pct > 0
      ? Math.min(100, (risk.current_drawdown_pct / risk.max_account_drawdown_pct) * 100)
      : 0;

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <ShieldAlert className="w-5 h-5 text-amber-400" />
          <div>
            <h2 className="text-base font-semibold text-white">Risk Management Panel</h2>
            <p className="text-xs text-slate-400">
              Monitoring-only risk telemetry — alerts warn on thresholds without interfering with EA orders
            </p>
          </div>
        </div>
        <button
          onClick={onOpenSettings}
          className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-slate-200 transition-colors"
        >
          Configure Thresholds
        </button>
      </div>

      {/* Warning Indicators */}
      <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4 space-y-2.5">
        <h3 className="text-sm font-semibold text-white">Active Risk Warning Indicators</h3>
        {risk.alerts.length === 0 ? (
          <div className="flex items-center gap-2 text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-lg px-3 py-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>All monitored risk metrics are within configured safety thresholds.</span>
          </div>
        ) : (
          <div className="space-y-2">
            {risk.alerts.map((a) => (
              <div
                key={a.id}
                className={`flex items-start gap-2.5 rounded-lg px-3.5 py-2.5 border text-xs ${
                  a.severity === 'critical'
                    ? 'bg-rose-500/12 border-rose-500/30 text-rose-200'
                    : a.severity === 'warning'
                    ? 'bg-amber-500/12 border-amber-500/30 text-amber-200'
                    : a.severity === 'success'
                    ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-200'
                    : 'bg-sky-500/12 border-sky-500/30 text-sky-200'
                }`}
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">{a.title}</div>
                  <div className="opacity-85 mt-0.5">{a.detail}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Threshold Progress Bars */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4 space-y-2">
          <div className="flex justify-between text-xs">
            <span className="text-slate-400">Daily Profit Target</span>
            <span className="font-mono-num text-emerald-400 font-semibold">
              {formatMoney(Math.max(0, overview.today_total_pnl), currency)} / {formatMoney(risk.daily_profit_target, currency)}
            </span>
          </div>
          <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
            <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${dailyProfitPct}%` }} />
          </div>
          <div className="text-[11px] text-slate-400 font-mono-num">{dailyProfitPct.toFixed(1)}% achieved</div>
        </div>

        <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4 space-y-2">
          <div className="flex justify-between text-xs">
            <span className="text-slate-400">Daily Loss Limit</span>
            <span className="font-mono-num text-rose-400 font-semibold">
              {formatMoney(dailyLossUsed, currency)} / {formatMoney(risk.daily_loss_limit, currency)}
            </span>
          </div>
          <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
            <div className="h-full bg-rose-500 rounded-full" style={{ width: `${dailyLossPct}%` }} />
          </div>
          <div className="text-[11px] text-slate-400 font-mono-num">{dailyLossPct.toFixed(1)}% used</div>
        </div>

        <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4 space-y-2">
          <div className="flex justify-between text-xs">
            <span className="text-slate-400">Max Account Drawdown Limit</span>
            <span className="font-mono-num text-amber-300 font-semibold">
              {risk.current_drawdown_pct.toFixed(2)}% / {risk.max_account_drawdown_pct.toFixed(2)}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
            <div className="h-full bg-amber-500 rounded-full" style={{ width: `${ddPctOfLimit}%` }} />
          </div>
          <div className="text-[11px] text-slate-400 font-mono-num">Peak-to-equity decline</div>
        </div>
      </div>

      {/* Risk KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        {[
          { label: 'Current Drawdown %', val: `${risk.current_drawdown_pct.toFixed(2)}%`, cls: 'text-rose-400' },
          { label: 'Configured Risk / Trade', val: `${risk.risk_per_trade_pct.toFixed(2)}%`, cls: 'text-white' },
          { label: 'Total Open Exposure (Notional)', val: formatMoney(risk.total_open_exposure, currency), cls: 'text-white' },
          { label: 'Total Open Lot Size', val: `${risk.total_open_lots.toFixed(2)} lots`, cls: 'text-sky-300' },
          { label: 'Consecutive Winning Trades', val: String(risk.consecutive_wins), cls: 'text-emerald-400' },
          { label: 'Consecutive Losing Trades', val: String(risk.consecutive_losses), cls: 'text-rose-400' },
          { label: 'Largest Winning Trade', val: formatMoney(risk.largest_win, currency, { signed: true }), cls: pnlColorClass(risk.largest_win) },
          { label: 'Largest Losing Trade', val: formatMoney(risk.largest_loss, currency), cls: 'text-rose-400' },
        ].map((item) => (
          <div key={item.label} className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-3.5">
            <div className="text-slate-400 text-[11px]">{item.label}</div>
            <div className={`text-sm font-bold font-mono-num mt-1 ${item.cls}`}>{item.val}</div>
          </div>
        ))}
      </div>
    </div>
  );
};
