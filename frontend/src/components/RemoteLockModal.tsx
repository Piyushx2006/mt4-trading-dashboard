import React, { useState } from 'react';
import { KeyRound, Lock, Server, ShieldCheck } from 'lucide-react';
import { getBackendBaseUrl, getDashboardAccessKey, isRemoteHosted, setRemoteConnection } from '../utils/api';

interface RemoteLockModalProps {
  authRequired: boolean;
  needsRemoteSetup: boolean;
  errorMsg: string | null;
  onUnlock: () => void;
}

export const RemoteLockModal: React.FC<RemoteLockModalProps> = ({
  authRequired,
  needsRemoteSetup,
  errorMsg,
  onUnlock,
}) => {
  const configuredBase = getBackendBaseUrl();
  const [backendUrl, setBackendUrl] = useState(configuredBase);
  const [accessKey, setAccessKey] = useState(getDashboardAccessKey());
  const [showServerField, setShowServerField] = useState(!configuredBase && isRemoteHosted());
  const remote = isRemoteHosted();

  if (!authRequired && !needsRemoteSetup) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const customUrl = showServerField ? backendUrl.trim() : '';
    setRemoteConnection(customUrl, accessKey);
    onUnlock();
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#090d14]/95 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#0f1520] border border-white/[0.09] shadow-2xl p-6 space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
            <Lock className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">Private MT4 Terminal Access</h2>
            <p className="text-xs text-slate-400">
              Enter your Dashboard Access Key to unlock live MT4 telemetry.
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-lg bg-rose-500/12 border border-rose-500/30 px-3 py-2 text-xs text-rose-300">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {remote && showServerField && (
            <label className="block space-y-1.5">
              <span className="flex items-center gap-1.5 text-slate-300 font-medium">
                <Server className="w-3.5 h-3.5 text-sky-400" />
                <span>Private HTTPS Backend URL</span>
              </span>
              <input
                id="backend-url"
                name="backend_url"
                type="url"
                required
                placeholder="https://your-tunnel.lhr.life"
                value={backendUrl}
                onChange={(e) => setBackendUrl(e.target.value)}
                className="w-full bg-[#090d14] border border-white/[0.1] rounded-lg px-3 py-2.5 text-white font-mono-num focus:outline-none focus:border-emerald-500/50"
              />
            </label>
          )}

          <label className="block space-y-1.5">
            <span className="flex items-center gap-1.5 text-slate-300 font-medium">
              <KeyRound className="w-3.5 h-3.5 text-emerald-400" />
              <span>Dashboard Access Key</span>
            </span>
            <input
              id="dashboard-access-key"
              name="dashboard_access_key"
              type="password"
              autoComplete="current-password"
              required
              autoFocus
              placeholder="Enter Dashboard Access Key"
              value={accessKey}
              onChange={(e) => setAccessKey(e.target.value)}
              className="w-full bg-[#090d14] border border-white/[0.1] rounded-lg px-3 py-2.5 text-white font-mono-num focus:outline-none focus:border-emerald-500/50"
            />
          </label>

          <button
            type="submit"
            className="w-full py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition-colors flex items-center justify-center gap-2"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Unlock Live Terminal</span>
          </button>
        </form>

        <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>Stored in this browser tab&apos;s session only.</span>
          {remote && configuredBase && (
            <button
              type="button"
              onClick={() => setShowServerField((s) => !s)}
              className="text-sky-400 hover:text-sky-300 underline-offset-2 hover:underline shrink-0"
            >
              {showServerField ? 'Hide server URL' : 'Change server URL'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
