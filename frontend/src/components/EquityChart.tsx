import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ColorType, createChart, type IChartApi, type ISeriesApi, type UTCTimestamp } from 'lightweight-charts';
import type { EquityPoint } from '../types';

export type CurveMode = 'equity' | 'balance' | 'floating' | 'drawdown';
export type RangeFilter = '1D' | '1W' | '1M' | '3M' | 'ALL';

interface EquityChartProps {
  points: EquityPoint[];
  height?: number;
  defaultMode?: CurveMode;
  currency?: string;
}

export const EquityChart: React.FC<EquityChartProps> = ({
  points,
  height = 280,
  defaultMode = 'equity',
  currency = 'USD',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Area'> | null>(null);

  const [mode, setMode] = useState<CurveMode>(defaultMode);
  const [range, setRange] = useState<RangeFilter>('ALL');

  const filteredPoints = useMemo(() => {
    if (!points.length) return [];
    const nowSec = Math.floor(Date.now() / 1000);
    const cutoffs: Record<RangeFilter, number> = {
      '1D': nowSec - 86400,
      '1W': nowSec - 7 * 86400,
      '1M': nowSec - 30 * 86400,
      '3M': nowSec - 90 * 86400,
      ALL: 0,
    };
    const minTs = cutoffs[range];
    const subset = minTs > 0 ? points.filter((p) => p.timestamp >= minTs) : points;

    // Deduplicate strictly increasing timestamps required by lightweight-charts
    const map = new Map<number, EquityPoint>();
    for (const p of subset) {
      map.set(p.timestamp, p);
    }
    return Array.from(map.values()).sort((a, b) => a.timestamp - b.timestamp);
  }, [points, range]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: '#8b97a8',
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: 11,
      },
      grid: {
        vertLines: { color: 'rgba(255, 255, 255, 0.04)' },
        horzLines: { color: 'rgba(255, 255, 255, 0.05)' },
      },
      rightPriceScale: {
        borderColor: 'rgba(255, 255, 255, 0.08)',
      },
      timeScale: {
        borderColor: 'rgba(255, 255, 255, 0.08)',
        timeVisible: true,
        secondsVisible: false,
      },
      crosshair: {
        vertLine: { color: 'rgba(148, 163, 184, 0.35)' },
        horzLine: { color: 'rgba(148, 163, 184, 0.35)' },
      },
      height,
      width: el.clientWidth,
    });

    const isDrawdown = mode === 'drawdown';
    const isFloatingNeg =
      mode === 'floating' &&
      filteredPoints.length > 0 &&
      filteredPoints[filteredPoints.length - 1].floating_pnl < 0;

    const lineColor = isDrawdown || isFloatingNeg ? '#ef4444' : mode === 'balance' ? '#38bdf8' : '#10b981';
    const topColor =
      isDrawdown || isFloatingNeg
        ? 'rgba(239, 68, 68, 0.28)'
        : mode === 'balance'
        ? 'rgba(56, 189, 248, 0.24)'
        : 'rgba(16, 185, 129, 0.30)';
    const bottomColor = 'rgba(9, 13, 20, 0.01)';

    const areaSeries = chart.addAreaSeries({
      lineColor,
      topColor,
      bottomColor,
      lineWidth: 2,
      priceFormat: isDrawdown
        ? { type: 'custom', formatter: (v: number) => `${v.toFixed(2)}%` }
        : { type: 'price', precision: 2, minMove: 0.01 },
    });

    chartRef.current = chart;
    seriesRef.current = areaSeries;

    const ro = new ResizeObserver(() => {
      if (containerRef.current && chartRef.current) {
        chartRef.current.applyOptions({ width: containerRef.current.clientWidth });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
    };
  }, [height, mode, filteredPoints.length]);

  useEffect(() => {
    if (!seriesRef.current || !chartRef.current) return;
    const data = filteredPoints.map((p) => {
      let value = p.equity;
      if (mode === 'balance') value = p.balance;
      else if (mode === 'floating') value = p.floating_pnl;
      else if (mode === 'drawdown') value = p.drawdown_pct;
      return {
        time: p.timestamp as UTCTimestamp,
        value,
      };
    });
    seriesRef.current.setData(data);
    if (data.length > 0) {
      chartRef.current.timeScale().fitContent();
    }
  }, [filteredPoints, mode]);

  const titleMap: Record<CurveMode, string> = {
    equity: 'Equity Curve',
    balance: 'Balance Curve',
    floating: 'Floating P&L Curve',
    drawdown: 'Drawdown Curve (%)',
  };

  return (
    <div className="flex flex-col h-full">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-3">
          <h3 className="text-sm font-semibold text-slate-100 tracking-tight">{titleMap[mode]}</h3>
          <div className="flex items-center rounded-lg bg-[#090d14] p-0.5 border border-white/[0.06]">
            {(['1D', '1W', '1M', '3M', 'ALL'] as RangeFilter[]).map((r) => (
              <button
                key={r}
                onClick={() => setRange(r)}
                className={`px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors ${
                  range === r
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        <select
          value={mode}
          onChange={(e) => setMode(e.target.value as CurveMode)}
          aria-label="Curve metric"
          className="bg-[#090d14] border border-white/[0.08] text-slate-200 text-xs rounded-lg px-2.5 py-1 focus:outline-none focus:border-emerald-500/50"
        >
          <option value="equity">Equity ({currency})</option>
          <option value="balance">Balance ({currency})</option>
          <option value="floating">Floating P&L</option>
          <option value="drawdown">Drawdown %</option>
        </select>
      </div>

      {filteredPoints.length === 0 ? (
        <div
          style={{ height }}
          className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/[0.08] bg-[#090d14]/60 text-center px-4"
        >
          <p className="text-xs font-medium text-slate-300">No historical MT4 snapshots recorded yet</p>
          <p className="text-[11px] text-slate-500 mt-1">
            Curve populates automatically as live MT4 balance &amp; equity telemetry streams in.
          </p>
        </div>
      ) : (
        <div ref={containerRef} className="w-full" style={{ height }} />
      )}
    </div>
  );
};
