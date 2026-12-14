export function currencySymbol(currency?: string): string {
  const code = (currency || 'USD').toUpperCase();
  if (code === 'USD') return '$';
  if (code === 'EUR') return '€';
  if (code === 'GBP') return '£';
  if (code === 'JPY') return '¥';
  if (code === 'USC') return '¢';
  return `${code} `;
}

export function formatMoney(
  value: number,
  currency = 'USD',
  options: { signed?: boolean; decimals?: number } = {}
): string {
  const { signed = false, decimals = 2 } = options;
  const sym = currencySymbol(currency);
  const absVal = Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  if (value < 0) return `-${sym}${absVal}`;
  if (signed && value > 0) return `+${sym}${absVal}`;
  return `${sym}${absVal}`;
}

export function formatPrice(price: number, digits = 5): string {
  if (!price || price === 0) return '—';
  const safeDigits = Math.min(Math.max(digits || 2, 0), 8);
  return price.toFixed(safeDigits);
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const remM = m % 60;
  if (h < 24) return remM > 0 ? `${h}h ${remM}m` : `${h}h`;
  const d = Math.floor(h / 24);
  const remH = h % 24;
  return remH > 0 ? `${d}d ${remH}h` : `${d}d`;
}

export function formatTimeOnly(epochSec?: number | null): string {
  if (!epochSec) return '—';
  const d = new Date(epochSec * 1000);
  return d.toLocaleTimeString('en-GB', { hour12: false });
}

export function formatDateTime(epochSec?: number | null): string {
  if (!epochSec) return '—';
  const d = new Date(epochSec * 1000);
  return d.toLocaleString('en-GB', {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

export function formatPeriodLabel(minutes?: number): string {
  if (!minutes) return '—';
  if (minutes < 60) return `M${minutes}`;
  if (minutes === 60) return 'H1';
  if (minutes === 240) return 'H4';
  if (minutes === 1440) return 'D1';
  if (minutes === 10080) return 'W1';
  if (minutes === 43200) return 'MN1';
  return `M${minutes}`;
}

export function pnlColorClass(val: number): string {
  if (val > 0) return 'text-emerald-400';
  if (val < 0) return 'text-rose-400';
  return 'text-slate-300';
}
