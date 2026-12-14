import React, { useEffect, useState } from 'react';
import { Check, Download, Save, Server, Settings } from 'lucide-react';
import type { DashboardBundle, DashboardSettings } from '../types';
import { apiFetch } from '../utils/api';

interface SettingsViewProps {
  bundle: DashboardBundle;
  onSaved: () => Promise<void>;
}

interface HealthInfo {
  status: string;
  auth_required?: boolean;
  mt4_connected: boolean;
  transport_mode: string;
  database_backend: string;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ bundle, onSaved }) => {
  const [form, setForm] = useState<DashboardSettings>(bundle.settings);
  const [symbolsText, setSymbolsText] = useState(bundle.settings.monitored_symbols.join(', '));
  const [magicsText, setMagicsText] = useState(bundle.settings.magic_filter.join(', '));
  const [saving, setSaving] = useState(false);
  const [savedOk, setSavedOk] = useState(false);
  const [health, setHealth] = useState<HealthInfo | null>(null);

  useEffect(() => {
    setForm(bundle.settings);
    setSymbolsText(bundle.settings.monitored_symbols.join(', '));
    setMagicsText(bundle.settings.magic_filter.join(', '));
  }, [bundle.settings]);

  useEffect(() => {
    apiFetch('/api/v1/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setHealth(d))
      .catch(() => {});
  }, [bundle.connected]);

  const exportAllCsv = async () => {
    const res = await apiFetch('/api/v1/trades/export.csv');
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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedOk(false);
    try {
      const monitored_symbols = symbolsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const magic_filter = magicsText
        .split(',')
        .map((s) => parseInt(s.trim(), 10))
        .filter((n) => !Number.isNaN(n));

      const res = await apiFetch('/api/v1/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          monitored_symbols,
          magic_filter,
        }),
      });
      if (res.ok) {
        setSavedOk(true);
        await onSaved();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Settings className="w-5 h-5 text-emerald-400" />
          <div>
            <h2 className="text-base font-semibold text-white">Terminal &amp; Risk Settings</h2>
            <p className="text-xs text-slate-400">
              Configure MT4 companion bridge integration, risk thresholds, filters, and CSV export
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={exportAllCsv}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-xs font-medium text-emerald-300"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export All Trades CSV</span>
        </button>
      </div>

      {/* MT4 Connection & Integration Health */}
      <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Server className="w-4 h-4 text-sky-400" />
          <h3 className="text-sm font-semibold text-white">MT4 Bridge &amp; Integration Health</h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="rounded-lg bg-[#090d14] border border-white/[0.06] p-3">
            <div className="text-slate-400">Connected Account (Masked)</div>
            <div className="font-mono-num text-white font-semibold mt-1">
              {bundle.account ? `${bundle.account.broker} · ${bundle.account.account_masked}` : 'Not Connected'}
            </div>
            <div className="text-slate-400 mt-0.5">{bundle.account?.server || 'No active session'}</div>
          </div>

          <div className="rounded-lg bg-[#090d14] border border-white/[0.06] p-3">
            <div className="text-slate-400">Bridge Transport &amp; Storage</div>
            <div className="font-mono-num text-emerald-400 font-semibold mt-1">
              {health?.transport_mode || 'file / http'} · {health?.database_backend || 'sqlite'}
            </div>
            <div className="text-slate-400 mt-0.5">Credentials never stored in browser</div>
          </div>

          <div className="rounded-lg bg-[#090d14] border border-white/[0.06] p-3">
            <div className="text-slate-400">Remote Access Protection</div>
            <div className="font-mono-num text-slate-200 mt-1">
              {health?.auth_required ? 'Protected (X-Dashboard-Key Enabled)' : 'Localhost Open Mode'}
            </div>
          </div>
        </div>

        <div className="rounded-lg bg-[#090d14] border border-white/[0.06] p-3 text-xs text-slate-300 space-y-1">
          <div className="font-semibold text-white">How to Connect Your Exness / MT4 Terminal (Zero-Interference):</div>
          <p>
            1. Keep <code className="text-emerald-300">GOLD_MT4.ex4</code> running on your trading chart (e.g. XAUUSD / GBPUSD).
          </p>
          <p>
            2. Open a second chart in MT4 (any symbol), attach <code className="text-emerald-300">MT4_Dashboard_Bridge.ex4</code>, and ensure AutoTrading is enabled.
          </p>
          <p>
            3. Zero-config File Bridge syncs immediately. Optionally, add <code className="text-sky-300">http://127.0.0.1:8010</code> under MT4 <span className="text-slate-200">Tools → Options → Expert Advisors → Allow WebRequest</span> for sub-second HTTP push.
          </p>
        </div>
      </div>

      {/* Settings Form */}
      <form onSubmit={handleSave} className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <label className="space-y-1">
            <span className="text-slate-400">Daily Profit Target</span>
            <input
              type="number"
              step="0.01"
              value={form.daily_profit_target}
              onChange={(e) => setForm({ ...form, daily_profit_target: parseFloat(e.target.value) || 0 })}
              className="w-full bg-[#090d14] border border-white/[0.08] rounded-lg px-3 py-2 text-white font-mono-num"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Daily Loss Limit</span>
            <input
              type="number"
              step="0.01"
              value={form.daily_loss_limit}
              onChange={(e) => setForm({ ...form, daily_loss_limit: parseFloat(e.target.value) || 0 })}
              className="w-full bg-[#090d14] border border-white/[0.08] rounded-lg px-3 py-2 text-white font-mono-num"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Max Account Drawdown %</span>
            <input
              type="number"
              step="0.1"
              value={form.max_drawdown_pct}
              onChange={(e) => setForm({ ...form, max_drawdown_pct: parseFloat(e.target.value) || 0 })}
              className="w-full bg-[#090d14] border border-white/[0.08] rounded-lg px-3 py-2 text-white font-mono-num"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Risk Per Trade %</span>
            <input
              type="number"
              step="0.1"
              value={form.risk_per_trade_pct}
              onChange={(e) => setForm({ ...form, risk_per_trade_pct: parseFloat(e.target.value) || 0 })}
              className="w-full bg-[#090d14] border border-white/[0.08] rounded-lg px-3 py-2 text-white font-mono-num"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Open Positions Warning Threshold</span>
            <input
              type="number"
              value={form.max_open_positions_warn}
              onChange={(e) => setForm({ ...form, max_open_positions_warn: parseInt(e.target.value, 10) || 0 })}
              className="w-full bg-[#090d14] border border-white/[0.08] rounded-lg px-3 py-2 text-white font-mono-num"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Floating Loss Alert Threshold</span>
            <input
              type="number"
              step="1"
              value={form.floating_loss_warn}
              onChange={(e) => setForm({ ...form, floating_loss_warn: parseFloat(e.target.value) || 0 })}
              className="w-full bg-[#090d14] border border-white/[0.08] rounded-lg px-3 py-2 text-white font-mono-num"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Monitored Symbols (comma-separated, blank = all)</span>
            <input
              type="text"
              placeholder="e.g. XAUUSDm, BTCUSDm"
              value={symbolsText}
              onChange={(e) => setSymbolsText(e.target.value)}
              className="w-full bg-[#090d14] border border-white/[0.08] rounded-lg px-3 py-2 text-white font-mono-num"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Magic Number Filter (comma-separated, blank = all)</span>
            <input
              type="text"
              placeholder="e.g. 7799, 9977"
              value={magicsText}
              onChange={(e) => setMagicsText(e.target.value)}
              className="w-full bg-[#090d14] border border-white/[0.08] rounded-lg px-3 py-2 text-white font-mono-num"
            />
          </label>
          <label className="space-y-1">
            <span className="text-slate-400">Refresh Preference</span>
            <select
              value={form.refresh_interval_ms}
              onChange={(e) => setForm({ ...form, refresh_interval_ms: parseInt(e.target.value, 10) })}
              className="w-full bg-[#090d14] border border-white/[0.08] rounded-lg px-3 py-2 text-white"
            >
              <option value={250}>Ultra Fast (250ms)</option>
              <option value={500}>Real-Time (500ms)</option>
              <option value={1000}>Standard (1s)</option>
              <option value={3000}>Low Bandwidth (3s)</option>
            </select>
          </label>
        </div>

        <div className="pt-2 border-t border-white/[0.06] flex flex-wrap gap-4 text-xs">
          {[
            { key: 'notify_trade_open', label: 'New Trade Opened' },
            { key: 'notify_trade_close', label: 'Trade Closed' },
            { key: 'notify_risk_alerts', label: 'Risk & Drawdown Warnings' },
            { key: 'notify_connection', label: 'MT4 Connect/Disconnect' },
            { key: 'notify_browser', label: 'Browser Push Notifications' },
          ].map((opt) => (
            <label key={opt.key} className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(form[opt.key as keyof DashboardSettings])}
                onChange={(e) => setForm({ ...form, [opt.key]: e.target.checked })}
                className="rounded border-white/20 bg-[#090d14] text-emerald-500"
              />
              <span>{opt.label}</span>
            </label>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition-colors disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Save Preferences'}</span>
          </button>
          {savedOk && (
            <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
              <Check className="w-3.5 h-3.5" />
              Preferences saved
            </span>
          )}
        </div>
      </form>
    </div>
  );
};
