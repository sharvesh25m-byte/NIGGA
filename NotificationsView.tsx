import { Bell, CheckCheck, Droplets, OctagonAlert, Trash2 } from 'lucide-react';
import type { AppNotification } from '../types/esp32';
import { formatDateTime } from '../utils/flowLogic';

interface NotificationsViewProps {
  notifications: AppNotification[];
  onMarkAllRead: () => void;
  onClearAll: () => void;
}

export function NotificationsView({
  notifications,
  onMarkAllRead,
  onClearAll,
}: NotificationsViewProps) {
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Notifications</h1>
          <p className="text-sm text-slate-600 mt-1">
            Flow start and stop alerts triggered by real state changes
            {notifications.length > 0 && ` · ${notifications.length} total`}
          </p>
        </div>

        {notifications.length > 0 && (
          <div className="flex items-center gap-2.5 flex-wrap">
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2 min-h-[44px] text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors"
              >
                <CheckCheck className="w-4 h-4" aria-hidden="true" />
                <span>Mark all read</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClearAll}
              className="inline-flex items-center justify-center gap-2 px-3.5 py-2 min-h-[44px] text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              <span>Clear Alerts</span>
            </button>
          </div>
        )}
      </div>

      {notifications.length === 0 ? (
        <section className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-12 text-center">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <Bell className="w-6 h-6" aria-hidden="true" />
          </div>
          <h2 className="text-base font-bold text-slate-900 mt-4">No notifications yet</h2>
          <p className="text-sm text-slate-600 max-w-md mx-auto mt-1.5 leading-relaxed">
            Alerts appear automatically when water flow starts or stops on your ESP32.
          </p>
        </section>
      ) : (
        <div className="space-y-2.5" data-testid="notifications-list">
          {notifications.map((item) => {
            const isStarted = item.kind === 'flow_started';
            return (
              <article
                key={item.id}
                className={`bg-white border rounded-2xl p-4 sm:p-5 flex items-start gap-3.5 ${
                  !item.read ? 'border-sky-300' : 'border-slate-200'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    isStarted ? 'bg-sky-50 text-sky-600' : 'bg-slate-100 text-slate-700'
                  }`}
                  aria-hidden="true"
                >
                  {isStarted ? (
                    <Droplets className="w-5 h-5" />
                  ) : (
                    <OctagonAlert className="w-5 h-5" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                    <h2 className="text-sm font-bold text-slate-900">
                      {isStarted ? '💧 ' : '🛑 '}
                      {item.title}
                    </h2>
                    <span className="text-xs font-mono tabular-nums text-slate-500">
                      {formatDateTime(item.timestamp)}
                    </span>
                  </div>
                  <p className="text-sm text-slate-600 mt-1">{item.message}</p>
                  {item.detail && (
                    <p className="text-xs font-mono tabular-nums font-semibold text-slate-800 mt-1.5">
                      {item.detail}
                    </p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
