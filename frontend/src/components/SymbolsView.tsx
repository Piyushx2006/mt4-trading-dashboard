import React from 'react';
import { Award, Globe2, TrendingDown } from 'lucide-react';
import type { SymbolRow } from '../types';
import { formatMoney, pnlColorClass } from '../utils/format';

interface SymbolsViewProps {
  symbols: SymbolRow[];
  currency: string;
}

export const SymbolsView: React.FC<SymbolsViewProps> = ({ symbols, currency }) => {
  const best = symbols.length > 0 ? symbols[0] : null;
  const worst = symbols.length > 0 ? symbols[symbols.length - 1] : null;

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Globe2 className="w-5 h-5 text-emerald-400" />
          <div>
            <h2 className="text-base font-semibold text-white">Multi-Symbol Monitor</h2>
            <p className="text-xs text-slate-400">
              Symbols are discovered automatically from live MT4 orders and history (supports all broker suffixes)
            </p>
          </div>
        </div>
        <span className="px-3 py-1 rounded-lg bg-[#090d14] border border-white/[0.06] text-xs font-mono-num text-slate-300">
          {symbols.length} Active Symbol{symbols.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Best & Worst Performing Symbol Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl bg-[#0f1520] border border-emerald-500/20 p-4">
          <div className="flex items-center gap-2 text-xs text-emerald-400 font-semibold">
            <Award className="w-4 h-4" />
            <span>Best-Performing Symbol</span>
          </div>
          {best ? (
            <div className="mt-2 flex items-baseline justify-between">
              <div>
                <div className="text-xl font-bold text-white">{best.symbol}</div>
                <div className="text-xs text-slate-400 font-mono-num mt-0.5">
                  {best.total_trades} closed trades · {best.win_rate.toFixed(1)}% win rate
                </div>
              </div>
              <div className={`text-xl font-bold font-mono-num ${pnlColorClass(best.net_pnl)}`}>
                {formatMoney(best.net_pnl, currency, { signed: true })}
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500 mt-2">No symbol trades recorded yet.</p>
          )}
        </div>

        <div className="rounded-xl bg-[#0f1520] border border-rose-500/20 p-4">
          <div className="flex items-center gap-2 text-xs text-rose-400 font-semibold">
            <TrendingDown className="w-4 h-4" />
            <span>Worst-Performing Symbol</span>
          </div>
          {worst ? (
            <div className="mt-2 flex items-baseline justify-between">
              <div>
                <div className="text-xl font-bold text-white">{worst.symbol}</div>
                <div className="text-xs text-slate-400 font-mono-num mt-0.5">
                  {worst.total_trades} closed trades · {worst.win_rate.toFixed(1)}% win rate
                </div>
              </div>
              <div className={`text-xl font-bold font-mono-num ${pnlColorClass(worst.net_pnl)}`}>
                {formatMoney(worst.net_pnl, currency, { signed: true })}
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500 mt-2">No symbol trades recorded yet.</p>
          )}
        </div>
      </div>

      {/* Multi-Symbol Table */}
      <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#0b1018] border-b border-white/[0.07] text-slate-400">
              <tr>
                <th className="py-2.5 px-4 font-medium">Symbol</th>
                <th className="py-2.5 px-4 font-medium text-right">Open Positions</th>
                <th className="py-2.5 px-4 font-medium text-right">Open Lot Size</th>
                <th className="py-2.5 px-4 font-medium text-right">Floating P&amp;L</th>
                <th className="py-2.5 px-4 font-medium text-right">Realized P&amp;L</th>
                <th className="py-2.5 px-4 font-medium text-right">Net P&amp;L</th>
                <th className="py-2.5 px-4 font-medium text-right">Win Rate</th>
                <th className="py-2.5 px-4 font-medium text-right">Total Trades</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {symbols.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-slate-500">
                    No symbols detected yet. Symbols appear automatically once MT4 syncs trades.
                  </td>
                </tr>
              ) : (
                symbols.map((s) => (
                  <tr key={s.symbol} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 px-4 font-semibold text-white">{s.symbol}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{s.open_positions}</td>
                    <td className="py-2.5 px-4 text-right font-mono-num">{s.open_lots.toFixed(2)}</td>
                    <td className={`py-2.5 px-4 text-right font-mono-num ${pnlColorClass(s.floating_pnl)}`}>
                      {formatMoney(s.floating_pnl, currency, { signed: true })}
                    </td>
                    <td className={`py-2.5 px-4 text-right font-mono-num ${pnlColorClass(s.realized_pnl)}`}>
                      {formatMoney(s.realized_pnl, currency, { signed: true })}
                    </td>
                    <td className={`py-2.5 px-4 text-right font-mono-num font-bold ${pnlColorClass(s.net_pnl)}`}>
                      {formatMoney(s.net_pnl, currency, { signed: true })}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-slate-200">{s.win_rate.toFixed(1)}%</td>
                    <td className="py-2.5 px-4 text-right font-mono-num text-slate-300">{s.total_trades}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
