import React from 'react';
import { Bell, Clock, Maximize2, Menu, Minimize2, RefreshCw } from 'lucide-react';
import type { AccountInfo } from '../types';
import { formatTimeOnly } from '../utils/format';

interface TopBarProps {
  account: AccountInfo | null;
  connected: boolean;
  wsConnected: boolean;
  unreadNotifications: number;
  serverUtc: number;
  onOpenMobileMenu: () => void;
  onOpenNotifications: () => void;
  onRefresh: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  account,
  connected,
  wsConnected,
  unreadNotifications,
  serverUtc,
  onOpenMobileMenu,
  onOpenNotifications,
  onRefresh,
}) => {
  const [isFullscreen, setIsFullscreen] = React.useState(false);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen?.().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const initials = (account?.account_name || account?.broker || 'MT')
    .split(' ')
    .map((s) => s[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="h-16 bg-[#0b1018]/95 backdrop-blur border-b border-white/[0.07] px-4 lg:px-6 flex items-center justify-between gap-3 sticky top-0 z-30">
      {/* Left: mobile menu + Broker & Account info */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onOpenMobileMenu}
          aria-label="Open menu"
          className="lg:hidden p-2 rounded-lg text-slate-300 hover:bg-white/[0.06] border border-white/[0.07]"
        >
          <Menu className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-2.5 bg-[#101723] border border-white/[0.07] rounded-xl px-3 py-1.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-[11px] font-bold text-amber-400 shrink-0">
            {(account?.broker || 'MT4').slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-white truncate max-w-[140px] sm:max-w-[200px]">
                {account?.broker || 'No MT4 Terminal Connected'}
              </span>
              {account && (
                <span className="hidden sm:inline-block text-[10px] px-1.5 py-0.5 rounded bg-white/[0.06] text-slate-300 font-medium">
                  {account.is_demo ? 'DEMO' : 'REAL'} · 1:{account.leverage}
                </span>
              )}
            </div>
            <div className="text-[11px] text-slate-400 font-mono-num truncate">
              {account ? `${account.account_name || 'Account'} · ${account.account_masked}` : 'Attach MT4_Dashboard_Bridge to MT4'}
            </div>
          </div>
        </div>

        {/* MT4 Connection Indicator */}
        <div
          className={`hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl border text-xs ${
            connected
              ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
              : 'bg-rose-500/10 border-rose-500/25 text-rose-300'
          }`}
        >
          <span
            className={`w-2 h-2 rounded-full ${
              connected ? 'bg-emerald-400 animate-pulse shadow-[0_0_8px_#10b981]' : 'bg-rose-500'
            }`}
          />
          <div>
            <div className="font-semibold leading-none">{connected ? 'MT4 Connected' : 'MT4 Disconnected'}</div>
            <div className="text-[10px] opacity-75 mt-0.5">
              {connected
                ? `Live (${account?.transport_mode || 'bridge'}) · ${account?.ping_ms ?? 0}ms`
                : wsConnected
                ? 'Backend ready · waiting MT4'
                : 'Reconnecting...'}
            </div>
          </div>
        </div>
      </div>

      {/* Right: Sync time, Server time, Notifications, Fullscreen */}
      <div className="flex items-center gap-2 sm:gap-4 shrink-0">
        <div className="hidden md:flex items-center gap-2 text-xs text-slate-300">
          <RefreshCw className="w-3.5 h-3.5 text-slate-400" />
          <div>
            <div className="text-[10px] text-slate-500 leading-none">Last Sync</div>
            <div className="font-mono-num text-xs text-slate-200 mt-0.5">
              {account?.last_sync_utc ? formatTimeOnly(account.last_sync_utc) : '—'}
            </div>
          </div>
        </div>

        <div className="hidden xl:flex items-center gap-2 text-xs text-slate-300">
          <Clock className="w-3.5 h-3.5 text-slate-400" />
          <div>
            <div className="text-[10px] text-slate-500 leading-none">Broker Server Time</div>
            <div className="font-mono-num text-xs text-slate-200 mt-0.5">
              {account?.server_time ? formatTimeOnly(account.server_time) : formatTimeOnly(serverUtc)}
            </div>
          </div>
        </div>

        <button
          onClick={onRefresh}
          title="Manual sync refresh"
          className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] border border-white/[0.06] transition-colors"
        >
          <RefreshCw className="w-4 h-4" />
        </button>

        <button
          onClick={onOpenNotifications}
          title="Notifications"
          className="relative p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] border border-white/[0.06] transition-colors"
        >
          <Bell className="w-4 h-4" />
          {unreadNotifications > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
              {unreadNotifications > 99 ? '99+' : unreadNotifications}
            </span>
          )}
        </button>

        <button
          onClick={toggleFullscreen}
          title="Toggle fullscreen"
          className="hidden sm:flex p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] border border-white/[0.06] transition-colors"
        >
          {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>

        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-emerald-500/25 to-sky-500/25 border border-white/10 flex items-center justify-center text-xs font-semibold text-slate-200">
          {initials}
        </div>
      </div>
    </header>
  );
};
