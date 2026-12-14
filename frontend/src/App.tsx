import React, { useMemo, useState } from 'react';
import { AnalyticsView } from './components/AnalyticsView';
import { EaMonitorView } from './components/EaMonitorView';
import { HistoryView } from './components/HistoryView';
import { NotificationsView } from './components/NotificationsView';
import { OverviewView } from './components/OverviewView';
import { PositionsView } from './components/PositionsView';
import { RemoteLockModal } from './components/RemoteLockModal';
import { RiskView } from './components/RiskView';
import { SettingsView } from './components/SettingsView';
import { Sidebar } from './components/Sidebar';
import { SymbolsView } from './components/SymbolsView';
import { TopBar } from './components/TopBar';
import { useDashboardData } from './hooks/useDashboardData';
import type { NavTab } from './types';
import { apiFetch } from './utils/api';

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const {
    bundle,
    analytics,
    wsConnected,
    authRequired,
    needsRemoteSetup,
    authError,
    triggerReconnect,
    refreshState,
    refreshAnalytics,
  } = useDashboardData();
  const currency = bundle.account?.currency || 'USD';

  const availableSymbols = useMemo(() => bundle.symbols.map((s) => s.symbol), [bundle.symbols]);

  const markNotificationsRead = async () => {
    await apiFetch('/api/v1/notifications/read', { method: 'POST' });
    await refreshState();
  };

  return (
    <div className="min-h-screen bg-[#090d14] text-slate-100 flex">
      <RemoteLockModal
        authRequired={authRequired}
        needsRemoteSetup={needsRemoteSetup}
        errorMsg={authError}
        onUnlock={triggerReconnect}
      />
      {/* Always-visible & collapsible primary sidebar */}
      <Sidebar
        activeTab={activeTab}
        onSelect={setActiveTab}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        unreadNotifications={bundle.unread_notifications}
        connected={bundle.connected}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          account={bundle.account}
          connected={bundle.connected}
          wsConnected={wsConnected}
          unreadNotifications={bundle.unread_notifications}
          serverUtc={bundle.server_utc}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenNotifications={() => setActiveTab('notifications')}
          onRefresh={refreshState}
        />

        <main className="flex-1 p-4 lg:p-5 max-w-[1680px] w-full mx-auto">
          {activeTab === 'overview' && <OverviewView bundle={bundle} onNavigate={setActiveTab} />}
          {activeTab === 'positions' && <PositionsView positions={bundle.open_positions} currency={currency} />}
          {activeTab === 'history' && (
            <HistoryView
              currency={currency}
              availableSymbols={availableSymbols}
              syncNonce={bundle.overview.total_trades}
            />
          )}
          {activeTab === 'analytics' && (
            <AnalyticsView bundle={bundle} analytics={analytics} onRefreshAnalytics={refreshAnalytics} />
          )}
          {activeTab === 'ea-monitor' && (
            <EaMonitorView ea={bundle.ea_monitor} events={bundle.activity_feed} currency={currency} />
          )}
          {activeTab === 'risk' && <RiskView bundle={bundle} onOpenSettings={() => setActiveTab('settings')} />}
          {activeTab === 'symbols' && <SymbolsView symbols={bundle.symbols} currency={currency} />}
          {activeTab === 'notifications' && (
            <NotificationsView notifications={bundle.notifications} onMarkAllRead={markNotificationsRead} />
          )}
          {activeTab === 'settings' && <SettingsView bundle={bundle} onSaved={refreshState} />}
        </main>
      </div>
    </div>
  );
};

export default App;
