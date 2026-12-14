import React, { useCallback, useEffect, useState } from 'react';
import { Clock, Download, Filter } from 'lucide-react';
import type { ClosedTrade } from '../types';
import { apiFetch } from '../utils/api';
import { formatDateTime, formatDuration, formatMoney, formatPrice, pnlColorClass } from '../utils/format';

interface HistoryViewProps {
  currency: string;
  availableSymbols: string[];
  syncNonce: number;
}

export const HistoryView: React.FC<HistoryViewProps> = ({ currency, availableSymbols, syncNonce }) => {
  const [period, setPeriod] = useState<string>('all');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [outcome, setOutcome] = useState<string>('all');
  const [direction, setDirection] = useState<string>('all');
  const [symbol, setSymbol] = useState<string>('ALL');
  const [trades, setTrades] = useState<ClosedTrade[]>([]);
  const [netTotal, setNetTotal] = useState<number>(0);
  const [winRate, setWinRate] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(false);

  const buildQuery = useCallback(() => {
    const params = new URLSearchParams();
    if (period !== 'all') params.set('period', period);
    if (period === 'custom') {
      if (startDate) params.set('start_date', startDate);
      if (endDate) params.set('end_date', endDate);
    }
    if (outcome !== 'all') params.set('outcome', outcome);
    if (direction !== 'all') params.set('direction', direction);
    if (symbol !== 'ALL') params.set('symbol', symbol);
    return params.toString();
  }, [period, startDate, endDate, outcome, direction, symbol]);

  const loadTrades = useCallback(async () => {
    setLoading(true);
    try {
      const qs = buildQuery();
      const res = await apiFetch(`/api/v1/trades${qs ? `?${qs}` : ''}`);
      if (res.ok) {
        const data = await res.json();
        setTrades(data.trades || []);
        setNetTotal(data.net_profit || 0);
        setWinRate(data.win_rate || 0);
      }
    } finally {
      setLoading(false);
    }
  }, [buildQuery]);

  useEffect(() => {
    loadTrades();
  }, [loadTrades, syncNonce]);

  const exportCsv = async () => {
    const qs = buildQuery();
    const res = await apiFetch(`/api/v1/trades/export.csv${qs ? `?${qs}` : ''}`);
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mt4_trade_history.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      {/* Header & Summary */}
      <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Clock className="w-5 h-5 text-emerald-400" />
          <div>
            <h2 className="text-base font-semibold text-white">Closed Trades &amp; History</h2>
            <p className="text-xs text-slate-400">
              Synchronized from MT4 <code className="text-slate-300">MODE_HISTORY</code> (Net P&amp;L = Profit + Swap + Commission)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="px-3 py-1.5 rounded-lg bg-[#090d14] border border-white/[0.06]">
            <span className="text-slate-400">Trades: </span>
            <strong className="font-mono-num text-white">{trades.length}</strong>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-[#090d14] border border-white/[0.06]">
            <span className="text-slate-400">Win Rate: </span>
            <strong className="font-mono-num text-white">{winRate.toFixed(1)}%</strong>
          </div>
          <div className="px-3 py-1.5 rounded-lg bg-[#090d14] border border-white/[0.06]">
            <span className="text-slate-400">Filtered Net P&amp;L: </span>
            <strong className={`font-mono-num ${pnlColorClass(netTotal)}`}>
              {formatMoney(netTotal, currency, { signed: true })}
            </strong>
          </div>
          <button
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 font-medium transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-3.5 flex flex-wrap items-center gap-2.5 text-xs">
        <div className="flex items-center gap-1.5 text-slate-400 mr-1">
          <Filter className="w-3.5 h-3.5" />
          <span>Filters:</span>
        </div>

        <div className="flex flex-wrap gap-1 bg-[#090d14] p-1 rounded-lg border border-white/[0.06]">
          {[
            { id: 'all', label: 'All Time' },
            { id: 'today', label: 'Today' },
            { id: 'yesterday', label: 'Yesterday' },
            { id: '7d', label: 'Last 7 Days' },
            { id: '30d', label: 'Last 30 Days' },
            { id: 'this_month', label: 'This Month' },
            { id: 'custom', label: 'Custom Range' },
          ].map((p) => (
            <button
              key={p.id}
              onClick={() => setPeriod(p.id)}
              className={`px-2.5 py-1 rounded-md transition-colors ${
                period === p.id
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {period === 'custom' && (
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="bg-[#090d14] border border-white/[0.08] rounded-lg px-2 py-1 text-slate-200"
            />
            <span className="text-slate-500">to</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="bg-[#090d14] border border-white/[0.08] rounded-lg px-2 py-1 text-slate-200"
            />
          </div>
        )}

        <select
          value={outcome}
          onChange={(e) => setOutcome(e.target.value)}
          className="bg-[#090d14] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-slate-200"
        >
          <option value="all">All Outcomes</option>
          <option value="win">Winning Trades</option>
          <option value="loss">Losing Trades</option>
        </select>

        <select
          value={direction}
          onChange={(e) => setDirection(e.target.value)}
          className="bg-[#090d14] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-slate-200"
        >
          <option value="all">BUY &amp; SELL</option>
          <option value="BUY">BUY Only</option>
          <option value="SELL">SELL Only</option>
        </select>

        <select
          value={symbol}
          onChange={(e) => setSymbol(e.target.value)}
          className="bg-[#090d14] border border-white/[0.08] rounded-lg px-2.5 py-1.5 text-slate-200"
        >
          <option value="ALL">All Symbols</option>
          {availableSymbols.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {/* History Table */}
      <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#0b1018] border-b border-white/[0.07] text-slate-400">
              <tr>
                <th className="py-2.5 px-3 font-medium">Ticket ID</th>
                <th className="py-2.5 px-3 font-medium">Symbol</th>
                <th className="py-2.5 px-3 font-medium">Direction</th>
                <th className="py-2.5 px-3 font-medium text-right">Lot Size</th>
                <th className="py-2.5 px-3 font-medium text-right">Entry Price</th>
                <th className="py-2.5 px-3 font-medium text-right">Exit Price</th>
                <th className="py-2.5 px-3 font-medium text-right">SL</th>
                <th className="py-2.5 px-3 font-medium text-right">TP</th>
                <th className="py-2.5 px-3 font-medium text-right">Net P&amp;L</th>
                <th className="py-2.5 px-3 font-medium text-right">Commission</th>
                <th className="py-2.5 px-3 font-medium text-right">Swap</th>
                <th className="py-2.5 px-3 font-medium text-right">Opening Time</th>
                <th className="py-2.5 px-3 font-medium text-right">Closing Time</th>
                <th className="py-2.5 px-3 font-medium text-right">Duration</th>
                <th className="py-2.5 px-3 font-medium text-right">Magic</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {loading && trades.length === 0 ? (
                <tr>
                  <td colSpan={15} className="py-10 text-center text-slate-400">
                    Loading trade history...
                  </td>
                </tr>
              ) : trades.length === 0 ? (
                <tr>
                  <td colSpan={15} className="py-10 text-center text-slate-500">
                    No closed trades match the selected filters.
                  </td>
                </tr>
              ) : (
                trades.map((t) => (
                  <tr key={t.ticket} className="hover:bg-white/[0.02]">
                    <td className="py-2.5 px-3 font-mono-num text-slate-200 whitespace-nowrap">
                      #{t.ticket}
                      {t.is_partial && (
                        <span className="ml-1.5 px-1 py-0.5 text-[9px] rounded bg-amber-500/15 text-amber-300 border border-amber-500/25">
                          PARTIAL
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-semibold text-white whitespace-nowrap">{t.symbol}</td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          t.order_type === 'BUY'
                            ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                        }`}
                      >
                        {t.order_type}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num">{t.lots.toFixed(2)}</td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-slate-300">
                      {formatPrice(t.open_price, t.digits)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-white">
                      {formatPrice(t.close_price, t.digits)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-slate-400">
                      {formatPrice(t.sl, t.digits)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-slate-400">
                      {formatPrice(t.tp, t.digits)}
                    </td>
                    <td className={`py-2.5 px-3 text-right font-mono-num font-bold ${pnlColorClass(t.net_profit)}`}>
                      {formatMoney(t.net_profit, currency, { signed: true })}
                    </td>
                    <td className={`py-2.5 px-3 text-right font-mono-num ${pnlColorClass(t.commission)}`}>
                      {formatMoney(t.commission, currency, { signed: true })}
                    </td>
                    <td className={`py-2.5 px-3 text-right font-mono-num ${pnlColorClass(t.swap)}`}>
                      {formatMoney(t.swap, currency, { signed: true })}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-slate-400 whitespace-nowrap">
                      {formatDateTime(t.open_time)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-slate-300 whitespace-nowrap">
                      {formatDateTime(t.close_time)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-slate-300 whitespace-nowrap">
                      {formatDuration(t.duration_sec)}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono-num text-slate-400">{t.magic}</td>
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
