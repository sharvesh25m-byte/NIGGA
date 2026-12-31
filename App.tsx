import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ConfirmDialog } from './components/ConfirmDialog';
import { DashboardView } from './components/DashboardView';
import { FlowHistoryView } from './components/FlowHistoryView';
import { HeaderNav } from './components/HeaderNav';
import { NotificationsView } from './components/NotificationsView';
import { SettingsView } from './components/SettingsView';
import { ToastContainer } from './components/ToastContainer';
import {
  ESP32ApiError,
  getESP32Status,
  resetTotalUsage,
  testESP32Connection,
  type ESP32ConnectionTestResult,
} from './services/esp32Api';
import {
  loadFlowHistory,
  loadNotifications,
  loadSettings,
  saveFlowHistory,
  saveNotifications,
  saveSettings,
} from './services/storage';
import type {
  ActiveFlowSession,
  AppNotification,
  AppSettings,
  AppTab,
  ConnectionDiagnostics,
  ESP32StatusResponse,
  FlowSessionRecord,
  ToastItem,
} from './types/esp32';
import {
  buildStatusUrl,
  classifyConnectionError,
  evaluateFlowTransition,
} from './utils/flowLogic';

export default function App() {
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [flowHistory, setFlowHistory] = useState<FlowSessionRecord[]>(() => loadFlowHistory());
  const [notifications, setNotifications] = useState<AppNotification[]>(() => loadNotifications());
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const [latestStatus, setLatestStatus] = useState<ESP32StatusResponse | null>(null);
  const [activeSession, setActiveSession] = useState<ActiveFlowSession | null>(null);
  const [isRetrying, setIsRetrying] = useState(false);

  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [resetFeedback, setResetFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [clearHistoryDialogOpen, setClearHistoryDialogOpen] = useState(false);

  const [diagnostics, setDiagnostics] = useState<ConnectionDiagnostics>(() => {
    const initialSettings = loadSettings();
    return {
      ip: initialSettings.esp32Ip,
      apiUrl: buildStatusUrl(initialSettings.esp32Ip),
      status: initialSettings.esp32Ip ? 'connecting' : 'unconfigured',
      activeTransport: null,
      reconnectAttempts: 0,
      lastSuccessfulUpdate: null,
      lastError: null,
      errorCategory: null,
      troubleshootingHint: null,
      isMixedContentRisk: false,
    };
  });

  // Mutable refs for safe polling & automatic reconnection without stale closures
  const prevFlowingRef = useRef<boolean | null>(null);
  const activeSessionRef = useRef<ActiveFlowSession | null>(null);
  const inFlightRef = useRef(false);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: ToastItem) => {
      setToasts((prev) => [toast, ...prev].slice(0, 4));
      setTimeout(() => {
        dismissToast(toast.id);
      }, 6500);
    },
    [dismissToast]
  );

  const handleSuccessfulStatus = useCallback(
    (
      status: ESP32StatusResponse,
      ip: string,
      transport: 'direct' | 'relay',
      resolvedApiUrl?: string
    ) => {
      const nowMs = Date.now();
      const transition = evaluateFlowTransition(
        prevFlowingRef.current,
        status,
        activeSessionRef.current,
        nowMs
      );

      prevFlowingRef.current = status.waterFlowing;
      activeSessionRef.current = transition.nextActiveSession;
      setActiveSession(transition.nextActiveSession);
      setLatestStatus(status);

      setDiagnostics({
        ip,
        apiUrl: resolvedApiUrl || buildStatusUrl(ip),
        status: 'connected',
        activeTransport: transport,
        reconnectAttempts: 0,
        lastSuccessfulUpdate: nowMs,
        lastError: null,
        errorCategory: null,
        troubleshootingHint: null,
        isMixedContentRisk: false,
      });

      if (transition.completedSession) {
        setFlowHistory((prev) => {
          const updated = [transition.completedSession!, ...prev];
          saveFlowHistory(updated);
          return updated;
        });
      }

      if (transition.notification) {
        const shouldNotify =
          (transition.notification.kind === 'flow_started' &&
            settingsRef.current.notifyFlowStarted) ||
          (transition.notification.kind === 'flow_stopped' &&
            settingsRef.current.notifyFlowStopped);

        if (shouldNotify) {
          const id = `notif_${nowMs}_${Math.random().toString(36).slice(2, 7)}`;
          const notifRecord: AppNotification = {
            id,
            kind: transition.notification.kind,
            title: transition.notification.title,
            message: transition.notification.message,
            detail: transition.notification.detail,
            timestamp: nowMs,
            read: false,
          };

          setNotifications((prev) => {
            const updated = [notifRecord, ...prev].slice(0, 100);
            saveNotifications(updated);
            return updated;
          });

          pushToast({
            id,
            kind: transition.notification.kind,
            title: transition.notification.title,
            message: transition.notification.message,
            detail: transition.notification.detail,
            timestamp: nowMs,
          });
        }
      }
    },
    [pushToast]
  );

  const pollOnce = useCallback(
    async (ip: string) => {
      if (!ip.trim() || inFlightRef.current) return;
      inFlightRef.current = true;

      const currentMode = settingsRef.current.connectionMode;
      const targetApiUrl = buildStatusUrl(ip);

      try {
        const result = await getESP32Status(ip, currentMode);
        if (settingsRef.current.esp32Ip === ip) {
          handleSuccessfulStatus(result.status, ip, result.transport, result.apiUrl);
        }
      } catch (err) {
        if (settingsRef.current.esp32Ip !== ip) return;
        const classified =
          err instanceof ESP32ApiError
            ? err.classified
            : classifyConnectionError(
                err,
                typeof window !== 'undefined' ? window.location.protocol : 'http:',
                targetApiUrl
              );

        setDiagnostics((prev) => ({
          ...prev,
          ip,
          apiUrl: targetApiUrl,
          status: 'disconnected',
          activeTransport: null,
          reconnectAttempts: prev.reconnectAttempts + 1,
          lastError: classified.rawMessage,
          errorCategory: classified.category,
          troubleshootingHint: classified.troubleshootingHint,
          isMixedContentRisk: classified.isMixedContentRisk,
        }));
      } finally {
        inFlightRef.current = false;
      }
    },
    [handleSuccessfulStatus]
  );

  // Continuous live polling + automatic reconnection when ESP32 becomes available
  useEffect(() => {
    const ip = settings.esp32Ip.trim();
    if (!ip) {
      setDiagnostics({
        ip: '',
        apiUrl: '',
        status: 'unconfigured',
        activeTransport: null,
        reconnectAttempts: 0,
        lastSuccessfulUpdate: null,
        lastError: null,
        errorCategory: null,
        troubleshootingHint: null,
        isMixedContentRisk: false,
      });
      return;
    }

    setDiagnostics((prev) => ({
      ...prev,
      ip,
      apiUrl: buildStatusUrl(ip),
      status: prev.ip === ip && prev.status === 'connected' ? 'connected' : 'connecting',
    }));

    void pollOnce(ip);

    const timer = setInterval(() => {
      void pollOnce(ip);
    }, settings.pollingIntervalMs);

    const handleReconnectTrigger = () => {
      if (document.visibilityState === 'visible') {
        void pollOnce(ip);
      }
    };

    window.addEventListener('online', handleReconnectTrigger);
    document.addEventListener('visibilitychange', handleReconnectTrigger);

    return () => {
      clearInterval(timer);
      window.removeEventListener('online', handleReconnectTrigger);
      document.removeEventListener('visibilitychange', handleReconnectTrigger);
    };
  }, [settings.esp32Ip, settings.pollingIntervalMs, settings.connectionMode, pollOnce]);

  const handleSaveSettings = useCallback((nextSettings: AppSettings) => {
    const ipChanged = nextSettings.esp32Ip !== settingsRef.current.esp32Ip;
    const modeChanged = nextSettings.connectionMode !== settingsRef.current.connectionMode;
    saveSettings(nextSettings);
    setSettings(nextSettings);

    if (ipChanged || modeChanged) {
      if (ipChanged) {
        prevFlowingRef.current = null;
        activeSessionRef.current = null;
        setActiveSession(null);
        setLatestStatus(null);
      }
      setDiagnostics((prev) => ({
        ...prev,
        ip: nextSettings.esp32Ip,
        apiUrl: buildStatusUrl(nextSettings.esp32Ip),
        status: nextSettings.esp32Ip ? 'connecting' : 'unconfigured',
        activeTransport: null,
        reconnectAttempts: 0,
        lastSuccessfulUpdate: ipChanged ? null : prev.lastSuccessfulUpdate,
        lastError: null,
        errorCategory: null,
        troubleshootingHint: null,
        isMixedContentRisk: false,
      }));
    }
  }, []);

  const handleTestConnection = useCallback(
    async (ip: string): Promise<ESP32ConnectionTestResult> => {
      const result = await testESP32Connection(ip, settingsRef.current.connectionMode);
      if (result.ok && result.status && result.transport && ip === settingsRef.current.esp32Ip) {
        handleSuccessfulStatus(result.status, ip, result.transport, result.apiUrl);
      }
      return result;
    },
    [handleSuccessfulStatus]
  );

  const handleRetryConnection = useCallback(async () => {
    const ip = settings.esp32Ip.trim();
    if (!ip) {
      setActiveTab('settings');
      return;
    }
    setIsRetrying(true);
    try {
      await pollOnce(ip);
    } finally {
      setIsRetrying(false);
    }
  }, [settings.esp32Ip, pollOnce]);

  const handleConfirmReset = useCallback(async () => {
    const ip = settings.esp32Ip.trim();
    if (!ip) return;

    setIsResetting(true);
    setResetFeedback(null);

    try {
      await resetTotalUsage(ip, settingsRef.current.connectionMode);
      const refreshed = await getESP32Status(ip, settingsRef.current.connectionMode);
      handleSuccessfulStatus(refreshed.status, ip, refreshed.transport, refreshed.apiUrl);
      setResetFeedback({
        ok: true,
        message: 'Total water usage has been reset on the ESP32.',
      });
      setResetDialogOpen(false);
    } catch (err) {
      const classified =
        err instanceof ESP32ApiError
          ? err.classified
          : classifyConnectionError(
              err,
              typeof window !== 'undefined' ? window.location.protocol : 'http:',
              buildStatusUrl(ip)
            );
      setResetFeedback({
        ok: false,
        message: `Failed to reset total usage: ${classified.rawMessage}`,
      });
      setResetDialogOpen(false);
    } finally {
      setIsResetting(false);
    }
  }, [settings.esp32Ip, handleSuccessfulStatus]);

  const handleSelectTab = useCallback((tab: AppTab) => {
    setActiveTab(tab);
    if (tab === 'notifications') {
      setNotifications((prev) => {
        if (prev.every((n) => n.read)) return prev;
        const updated = prev.map((n) => ({ ...n, read: true }));
        saveNotifications(updated);
        return updated;
      });
    }
  }, []);

  const handleMarkAllRead = useCallback(() => {
    setNotifications((prev) => {
      const updated = prev.map((n) => ({ ...n, read: true }));
      saveNotifications(updated);
      return updated;
    });
  }, []);

  const handleClearNotifications = useCallback(() => {
    setNotifications([]);
    saveNotifications([]);
  }, []);

  const handleConfirmClearHistory = useCallback(() => {
    setFlowHistory([]);
    saveFlowHistory([]);
    setClearHistoryDialogOpen(false);
  }, []);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F7FA] text-slate-900">
      <HeaderNav
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        connectionStatus={diagnostics.status}
        unreadCount={unreadCount}
        onPrimaryAction={handleRetryConnection}
        isTesting={isRetrying}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 pt-6 pb-24 md:pb-12">
        {activeTab === 'dashboard' && (
          <DashboardView
            latestStatus={latestStatus}
            diagnostics={diagnostics}
            activeSession={activeSession}
            onRetryConnection={handleRetryConnection}
            onRequestReset={() => {
              setResetFeedback(null);
              setResetDialogOpen(true);
            }}
            onGoToSettings={() => handleSelectTab('settings')}
            isRetrying={isRetrying}
            isResetting={isResetting}
            resetFeedback={resetFeedback}
          />
        )}

        {activeTab === 'history' && (
          <FlowHistoryView
            sessions={flowHistory}
            onRequestClearHistory={() => setClearHistoryDialogOpen(true)}
          />
        )}

        {activeTab === 'notifications' && (
          <NotificationsView
            notifications={notifications}
            onMarkAllRead={handleMarkAllRead}
            onClearAll={handleClearNotifications}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            settings={settings}
            onSaveSettings={handleSaveSettings}
            onTestConnection={handleTestConnection}
          />
        )}
      </main>

      <ConfirmDialog
        open={resetDialogOpen}
        title="Reset Total Water Usage"
        message="Are you sure you want to reset total water usage? Your local Flow History will remain saved."
        confirmLabel="Confirm Reset"
        isBusy={isResetting}
        onConfirm={handleConfirmReset}
        onCancel={() => setResetDialogOpen(false)}
      />

      <ConfirmDialog
        open={clearHistoryDialogOpen}
        title="Clear Local Flow History"
        message="Remove all locally saved flow session records? This does not reset the total counter on the ESP32."
        confirmLabel="Clear History"
        onConfirm={handleConfirmClearHistory}
        onCancel={() => setClearHistoryDialogOpen(false)}
      />
    </div>
  );
}
