import React from 'react';
import { Bot, Info, Terminal } from 'lucide-react';
import type { ActivityEvent, EaMonitorInfo } from '../types';
import { formatDateTime, formatMoney, formatPeriodLabel, pnlColorClass } from '../utils/format';

interface EaMonitorViewProps {
  ea: EaMonitorInfo;
  events: ActivityEvent[];
  currency: string;
}

export const EaMonitorView: React.FC<EaMonitorViewProps> = ({ ea, events, currency }) => {
  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Bot className="w-5 h-5 text-emerald-400" />
          <div>
            <h2 className="text-base font-semibold text-white">EA Bot Activity Monitor</h2>
            <p className="text-xs text-slate-400">
              Real-time MT4 Expert Advisor lifecycle, order events, and magic number telemetry
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`px-3 py-1 rounded-full text-xs font-semibold border ${
              ea.ea_status === 'Running'
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                : ea.ea_status === 'Stopped'
                ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                : 'bg-slate-500/15 text-slate-300 border-slate-500/30'
            }`}
          >
            EA Status: {ea.ea_status}
          </span>
        </div>
      </div>

      {/* Transparency Notice about Compiled EX4 */}
      <div className="rounded-xl bg-sky-500/10 border border-sky-500/25 px-4 py-3 flex items-start gap-3 text-xs">
        <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
        <div className="text-sky-200">
          <strong>Internal Strategy / Signal Logic:</strong>{' '}
          <span className="font-mono-num">{ea.internal_strategy_note}</span> — Only verifiable MT4 order events,
          magic numbers, terminal state, and MQL4 log entries are displayed.
        </div>
      </div>

      {/* EA Metadata Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-3.5">
          <div className="text-slate-400">EA Connection &amp; Account</div>
          <div className="text-sm font-semibold text-white mt-1">{ea.connection_status}</div>
          <div className="font-mono-num text-slate-400 mt-0.5">{ea.connected_account || '—'}</div>
        </div>
        <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-3.5">
          <div className="text-slate-400">Chart Symbol &amp; Magic Numbers</div>
          <div className="text-sm font-semibold text-white mt-1 font-mono-num">
            {ea.chart_symbol || '—'} ({formatPeriodLabel(ea.chart_period)})
          </div>
          <div className="font-mono-num text-emerald-400 mt-0.5">
            Magics: {ea.magic_numbers.length ? ea.magic_numbers.join(', ') : '—'}
          </div>
        </div>
        <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-3.5">
          <div className="text-slate-400">EA Open Positions</div>
          <div className="text-sm font-bold font-mono-num text-white mt-1">{ea.ea_open_positions}</div>
          <div className="text-slate-400 mt-0.5">Active EA-magic orders</div>
        </div>
        <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-3.5">
          <div className="text-slate-400">EA Daily / Total P&amp;L</div>
          <div className={`text-sm font-bold font-mono-num mt-1 ${pnlColorClass(ea.ea_daily_pnl)}`}>
            {formatMoney(ea.ea_daily_pnl, currency, { signed: true })} (Today)
          </div>
          <div className={`font-mono-num mt-0.5 ${pnlColorClass(ea.ea_total_pnl)}`}>
            {formatMoney(ea.ea_total_pnl, currency, { signed: true })} (Total)
          </div>
        </div>
      </div>

      {/* Last Event Timestamps */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        {[
          { label: 'Last Activity', ts: ea.last_activity_ts },
          { label: 'Last Trade Opened', ts: ea.last_trade_opened },
          { label: 'Last Trade Closed', ts: ea.last_trade_closed },
          { label: 'Last Order Modification', ts: ea.last_order_modified },
        ].map((item) => (
          <div key={item.label} className="rounded-xl bg-[#0d131d] border border-white/[0.06] px-3.5 py-2.5">
            <div className="text-slate-400 text-[11px]">{item.label}</div>
            <div className="font-mono-num text-slate-200 mt-1">{formatDateTime(item.ts)}</div>
          </div>
        ))}
      </div>

      {/* Real-time Activity Feed */}
      <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4">
        <div className="flex items-center gap-2 mb-3">
          <Terminal className="w-4 h-4 text-emerald-400" />
          <h3 className="text-sm font-semibold text-white">Real-Time EA &amp; Bridge Activity Feed</h3>
        </div>

        <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
          {events.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">
              No activity events recorded yet. Events stream live when orders open, modify, close, or MT4 logs update.
            </p>
          ) : (
            events.map((ev) => (
              <div
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[#090d14] border border-white/[0.05] px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${
                      ev.severity === 'success'
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        : ev.severity === 'error'
                        ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                        : ev.severity === 'warning'
                        ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                        : 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                    }`}
                  >
                    {ev.event_type.replace(/_/g, ' ')}
                  </span>
                  <span className="text-slate-200 break-words">{ev.message}</span>
                </div>
                <div className="font-mono-num text-[11px] text-slate-400 shrink-0">
                  {formatDateTime(ev.timestamp)} · {ev.source}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
