import React, { useMemo, useState } from 'react';
import { ArrowUpDown, Layers } from 'lucide-react';
import type { OpenPosition } from '../types';
import { formatDateTime, formatDuration, formatMoney, formatPrice, pnlColorClass } from '../utils/format';

interface PositionsViewProps {
  positions: OpenPosition[];
  currency: string;
}

type SortField = 'net_profit' | 'symbol' | 'lots' | 'open_time';

export const PositionsView: React.FC<PositionsViewProps> = ({ positions, currency }) => {
  const [sortBy, setSortBy] = useState<SortField>('open_time');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const toggleSort = (field: SortField) => {
    if (sortBy === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(field);
      setSortDir(field === 'symbol' ? 'asc' : 'desc');
    }
  };

  const sorted = useMemo(() => {
    const copy = [...positions];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'symbol') cmp = a.symbol.localeCompare(b.symbol);
      else if (sortBy === 'lots') cmp = a.lots - b.lots;
      else if (sortBy === 'net_profit') cmp = a.net_profit - b.net_profit;
      else cmp = a.open_time - b.open_time;
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return copy;
  }, [positions, sortBy, sortDir]);

  const totalFloating = useMemo(() => sorted.reduce((acc, p) => acc + p.net_profit, 0), [sorted]);
  const totalLots = useMemo(() => sorted.reduce((acc, p) => acc + p.lots, 0), [sorted]);
  const totalSwap = useMemo(() => sorted.reduce((acc, p) => acc + p.swap, 0), [sorted]);
  const totalComm = useMemo(() => sorted.reduce((acc, p) => acc + p.commission, 0), [sorted]);

  const SortHeader: React.FC<{ field: SortField; label: string; alignRight?: boolean }> = ({
    field,
    label,
    alignRight = false,
  }) => (
    <th className={`py-2.5 px-3 font-medium whitespace-nowrap ${alignRight ? 'text-right' : 'text-left'}`}>
      <button
        onClick={() => toggleSort(field)}
        className={`inline-flex items-center gap-1 hover:text-white transition-colors ${
          sortBy === field ? 'text-emerald-400' : 'text-slate-400'
        }`}
      >
        <span>{label}</span>
        <ArrowUpDown className="w-3 h-3" />
      </button>
    </th>
  );

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Layers className="w-5 h-5 text-emerald-400" />
          <div>
            <h2 className="text-base font-semibold text-white">Live Open Positions</h2>
            <p className="text-xs text-slate-400">
              Synchronized automatically from MT4 <code className="text-slate-300">MODE_TRADES</code>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs">
          <div className="px-3 py-1.5 rounded-lg bg-[#090d14] border border-white/[0.06]">
            <span className="text-slate-400">Active Orders: </span>
            <strong className="font-mono-num text-white">{sorted.length}</strong>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-[#090d14] border border-white/[0.06]">
            <span className="text-slate-400">Total Lots: </span>
            <strong className="font-mono-num text-white">{totalLots.toFixed(2)}</strong>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-[#090d14] border border-white/[0.06]">
            <span className="text-slate-400">Total Floating P&amp;L: </span>
            <strong className={`font-mono-num ${pnlColorClass(totalFloating)}`}>
              {formatMoney(totalFloating, currency, { signed: true })}
            </strong>
          </div>
        </div>
      </div>

      <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#0b1018] border-b border-white/[0.07] text-slate-400">
              <tr>
                <th className="py-2.5 px-3 font-medium whitespace-nowrap">Ticket ID</th>
                <SortHeader field="symbol" label="Symbol" />
                <th className="py-2.5 px-3 font-medium whitespace-nowrap">Buy/Sell</th>
                <SortHeader field="lots" label="Lot Size" alignRight />
                <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">Entry Price</th>
                <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">Current Market</th>
                <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">Stop Loss</th>
                <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">Take Profit</th>
                <SortHeader field="net_profit" label="Floating P&L" alignRight />
                <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">Swap</th>
                <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">Commission</th>
                <SortHeader field="open_time" label="Open Time" alignRight />
                <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">Magic</th>
                <th className="py-2.5 px-3 font-medium whitespace-nowrap">EA Identification</th>
                <th className="py-2.5 px-3 font-medium text-right whitespace-nowrap">Duration</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {sorted.length === 0 ? (
                <tr>
                  <td colSpan={15} className="py-12 text-center text-slate-500">
                    No active open positions on this MT4 account.
                  </td>
                </tr>
              ) : (
                sorted.map((p) => (
                  <tr
                    key={p.ticket}
                    className={`transition-colors hover:bg-white/[0.03] ${
                      p.net_profit > 0
                        ? 'bg-emerald-500/[0.04]'
                        : p.net_profit < 0
                        ? 'bg-rose-500/[0.04]'
                        : ''
                    }`}
                  >
                    <td className="py-2.5 px-3 font-mono-num text-slate-200 whitespace-nowrap">#{p.ticket}</td>
                    <td className="py-2.5 px-3 font-semibold text-white whitespace-nowrap">{p.symbol}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          p.order_type === 'BUY'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                        }`}
                      >
                        {p.order_type}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{p.lots.toFixed(2)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-slate-300">
                      {formatPrice(p.open_price, p.digits)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-white">
                      {formatPrice(p.current_price, p.digits)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-slate-400">
                      {formatPrice(p.sl, p.digits)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-slate-400">
                      {formatPrice(p.tp, p.digits)}
                    </td>
                    <td className={`py-2.5 px-3 text-right font-mono-num font-bold ${pnlColorClass(p.net_profit)}`}>
                      {formatMoney(p.net_profit, currency, { signed: true })}
                    </td>
                    <td className={`py-2.5 px-3 text-right font-mono-num ${pnlColorClass(p.swap)}`}>
                      {formatMoney(p.swap, currency, { signed: true })}
                    </td>
                    <td className={`py-2.5 px-3 text-right font-mono-num ${pnlColorClass(p.commission)}`}>
                      {formatMoney(p.commission, currency, { signed: true })}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-slate-400 whitespace-nowrap">
                      {formatDateTime(p.open_time)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-slate-300">{p.magic}</td>
                    <td className="py-2.5 px-3 text-slate-300 whitespace-nowrap">{p.ea_label}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-slate-200 whitespace-nowrap">
                      {formatDuration(p.duration_sec)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            {sorted.length > 0 && (
              <tfoot className="bg-[#0b1018] border-t border-white/[0.08] font-semibold">
                <tr>
                  <td colSpan={3} className="py-2.5 px-3 text-slate-300">
                    TOTAL ({sorted.length} Positions)
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono-num text-white">{totalLots.toFixed(2)}</td>
                  <td colSpan={4} />
                  <td className={`py-2.5 px-3 text-right font-mono-num ${pnlColorClass(totalFloating)}`}>
                    {formatMoney(totalFloating, currency, { signed: true })}
                  </td>
                  <td className={`py-2.5 px-3 text-right font-mono-num ${pnlColorClass(totalSwap)}`}>
                    {formatMoney(totalSwap, currency, { signed: true })}
                  </td>
                  <td className={`py-2.5 px-3 text-right font-mono-num ${pnlColorClass(totalComm)}`}>
                    {formatMoney(totalComm, currency, { signed: true })}
                  </td>
                  <td colSpan={4} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
};
