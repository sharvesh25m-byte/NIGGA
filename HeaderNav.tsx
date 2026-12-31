import { Bell, Droplets, History, LayoutDashboard, RefreshCw, Settings } from 'lucide-react';
import type { AppTab, ConnectionState } from '../types/esp32';

interface HeaderNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  connectionStatus: ConnectionState;
  unreadCount: number;
  onPrimaryAction: () => void;
  isTesting: boolean;
}

const NAV_ITEMS: { id: AppTab; label: string; mobileLabel: string }[] = [
  { id: 'dashboard', label: 'Dashboard', mobileLabel: 'Dashboard' },
  { id: 'history', label: 'Flow History', mobileLabel: 'History' },
  { id: 'notifications', label: 'Notifications', mobileLabel: 'Alerts' },
  { id: 'settings', label: 'Settings', mobileLabel: 'Settings' },
];

export function HeaderNav({
  activeTab,
  onSelectTab,
  connectionStatus,
  unreadCount,
  onPrimaryAction,
  isTesting,
}: HeaderNavProps) {
  const actionLabel =
    connectionStatus === 'unconfigured'
      ? 'Set IP'
      : connectionStatus === 'disconnected'
        ? isTesting
          ? 'Retrying...'
          : 'Retry'
        : isTesting
          ? 'Checking...'
          : 'Sync Now';

  const statusText =
    connectionStatus === 'connected'
      ? 'Connected'
      : connectionStatus === 'connecting'
        ? 'Connecting'
        : connectionStatus === 'unconfigured'
          ? 'Setup Needed'
          : 'Disconnected';

  const statusColorClass =
    connectionStatus === 'connected'
      ? 'text-emerald-700'
      : connectionStatus === 'connecting'
        ? 'text-sky-700'
        : connectionStatus === 'unconfigured'
          ? 'text-slate-600'
          : 'text-rose-700';

  return (
    <>
      {/* Desktop Top Bar (3-zone contract) + Compact Mobile Header */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-4 md:gap-8">
          {/* Zone 1: Single-line Brand Title */}
          <button
            type="button"
            onClick={() => onSelectTab('dashboard')}
            className="text-left font-bold tracking-tight text-slate-900 text-base md:text-lg whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-600 rounded"
          >
            Smart Water Flow Monitor
          </button>

          {/* Zone 2: Desktop Navigation Links */}
          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative py-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-600 rounded ${
                    isActive
                      ? 'text-sky-700 font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>
                    {item.label}
                    {item.id === 'notifications' && unreadCount > 0 ? ` (${unreadCount})` : ''}
                  </span>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-0 right-0 h-0.5 bg-sky-600 rounded-full"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Single Primary Action (Desktop) / Compact Status (Mobile) */}
          <div className="flex items-center gap-3 shrink-0">
            <span className={`md:hidden text-xs font-semibold whitespace-nowrap ${statusColorClass}`}>
              {statusText}
            </span>
            <button
              type="button"
              onClick={onPrimaryAction}
              disabled={isTesting}
              className="hidden md:inline-flex items-center gap-2 px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
            >
              {connectionStatus === 'unconfigured' ? (
                <Droplets className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <RefreshCw
                  className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
              )}
              <span>{actionLabel}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Fixed Bottom Tab Bar (Thumb Zone) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200"
      >
        <div className="grid grid-cols-4 h-16">
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            const Icon =
              item.id === 'dashboard'
                ? LayoutDashboard
                : item.id === 'history'
                  ? History
                  : item.id === 'notifications'
                    ? Bell
                    : Settings;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                aria-label={
                  item.id === 'notifications' && unreadCount > 0
                    ? `${item.label} (${unreadCount} unread)`
                    : item.label
                }
                className={`relative flex flex-col items-center justify-center min-h-[44px] gap-1 transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-sky-600 ${
                  isActive ? 'text-sky-700 font-semibold' : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                <div className="relative">
                  <Icon className="w-5 h-5" aria-hidden="true" />
                  {item.id === 'notifications' && unreadCount > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute -top-1 -right-1.5 w-2 h-2 rounded-full bg-sky-600"
                    />
                  )}
                </div>
                <span className="text-[11px] leading-none whitespace-nowrap">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
