import React from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  ChevronLeft,
  ChevronRight,
  Clock,
  Globe2,
  LayoutDashboard,
  Settings,
  ShieldAlert,
  TrendingUp,
  X,
} from 'lucide-react';
import type { NavTab } from '../types';

interface SidebarProps {
  activeTab: NavTab;
  onSelect: (tab: NavTab) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  unreadNotifications: number;
  connected: boolean;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'positions', label: 'Live Positions', icon: TrendingUp },
  { id: 'history', label: 'Trade History', icon: Clock },
  { id: 'analytics', label: 'P&L Analytics', icon: BarChart3 },
  { id: 'ea-monitor', label: 'EA Monitor', icon: Bot },
  { id: 'risk', label: 'Risk Management', icon: ShieldAlert },
  { id: 'symbols', label: 'Symbol Analysis', icon: Globe2 },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelect,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  unreadNotifications,
  connected,
}) => {
  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0b1018] border-r border-white/[0.07] select-none">
      {/* Brand header */}
      <div className="h-16 px-4 flex items-center justify-between border-b border-white/[0.06]">
        <div className="flex items-center gap-2.5 overflow-hidden">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500/30 to-sky-500/20 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <Activity className="w-4 h-4 text-emerald-400" />
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight text-white leading-none">MT4</div>
              <div className="text-[11px] text-slate-400 truncate mt-0.5">Trading Dashboard</div>
            </div>
          )}
        </div>

        <button
          onClick={onToggleCollapse}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden lg:flex w-7 h-7 items-center justify-center rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06] transition-colors"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>

        <button
          onClick={onCloseMobile}
          title="Close navigation"
          className="lg:hidden flex w-7 h-7 items-center justify-center rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary navigation */}
      <nav className="flex-1 px-2.5 py-4 space-y-1 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                onSelect(item.id);
                onCloseMobile();
              }}
              title={collapsed ? item.label : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-all relative ${
                isActive
                  ? 'bg-emerald-500/12 text-emerald-300 border border-emerald-500/25 shadow-[inset_0_0_20px_rgba(16,185,129,0.06)]'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04] border border-transparent'
              } ${collapsed ? 'justify-center px-2' : ''}`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-emerald-400' : 'text-slate-400'}`} />
              {!collapsed && <span className="truncate flex-1 text-left">{item.label}</span>}
              {item.id === 'notifications' && unreadNotifications > 0 && (
                <span
                  className={`${
                    collapsed ? 'absolute top-1.5 right-1.5 w-2 h-2 p-0' : 'px-1.5 py-0.5 text-[10px] leading-none'
                  } rounded-full bg-rose-500 text-white font-semibold`}
                >
                  {!collapsed ? unreadNotifications : ''}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom MT4 terminal badge */}
      <div className="p-3 border-t border-white/[0.06]">
        {collapsed ? (
          <div className="flex justify-center">
            <span
              className={`w-2.5 h-2.5 rounded-full ${
                connected ? 'bg-emerald-400 shadow-[0_0_8px_#10b981]' : 'bg-rose-500'
              }`}
              title={connected ? 'MT4 Connected' : 'MT4 Disconnected'}
            />
          </div>
        ) : (
          <div className="rounded-xl bg-[#0f1623] border border-white/[0.06] p-3">
            <div className="flex items-center gap-2">
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${
                  connected ? 'bg-emerald-400 animate-pulse' : 'bg-rose-500'
                }`}
              />
              <span className="text-xs font-semibold text-slate-200">Powered by MT4</span>
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              {connected ? 'Real-Time Monitoring Active' : 'Awaiting Companion Bridge'}
            </p>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Always visible primary desktop sidebar (collapsible) */}
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-200 ${
          collapsed ? 'w-[72px]' : 'w-[236px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Tablet / Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70 backdrop-blur-xs" onClick={onCloseMobile} />
          <aside className="relative w-64 max-w-[80vw] h-full z-10">{sidebarContent}</aside>
        </div>
      )}
    </>
  );
};
