import React from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import type { NotificationItem } from '../types';
import { formatDateTime } from '../utils/format';

interface NotificationsViewProps {
  notifications: NotificationItem[];
  onMarkAllRead: () => Promise<void>;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({ notifications, onMarkAllRead }) => {
  const requestBrowserPermission = async () => {
    if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
      await Notification.requestPermission();
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <Bell className="w-5 h-5 text-emerald-400" />
          <div>
            <h2 className="text-base font-semibold text-white">Notification Center</h2>
            <p className="text-xs text-slate-400">
              Real-time alerts for trades, risk limits, MT4 disconnect/reconnect, and EA events
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {typeof Notification !== 'undefined' && Notification.permission !== 'granted' && (
            <button
              onClick={requestBrowserPermission}
              className="px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-xs font-medium text-sky-300"
            >
              Enable Browser Popups
            </button>
          )}
          <button
            onClick={onMarkAllRead}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-slate-200"
          >
            <CheckCheck className="w-3.5 h-3.5" />
            <span>Mark All Read</span>
          </button>
        </div>
      </div>

      <div className="rounded-xl bg-[#0f1520] border border-white/[0.07] p-4 space-y-2.5">
        {notifications.length === 0 ? (
          <p className="text-xs text-slate-500 py-10 text-center">No notifications generated yet.</p>
        ) : (
          notifications.map((n) => (
            <div
              key={n.id}
              className={`rounded-lg border px-4 py-3 flex flex-wrap items-start justify-between gap-2 ${
                n.read ? 'bg-[#090d14]/60 border-white/[0.04]' : 'bg-[#121a28] border-emerald-500/25'
              }`}
            >
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  {!n.read && <span className="w-2 h-2 rounded-full bg-emerald-400" />}
                  <span className="text-xs font-semibold text-white">{n.title}</span>
                  <span className="text-[10px] uppercase px-1.5 py-0.5 rounded bg-white/[0.06] text-slate-400">
                    {n.category}
                  </span>
                </div>
                <p className="text-xs text-slate-300">{n.message}</p>
              </div>
              <span className="text-[11px] font-mono-num text-slate-500">{formatDateTime(n.timestamp)}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
