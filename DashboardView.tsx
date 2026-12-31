import {
  Activity,
  AlertCircle,
  Droplets,
  Gauge,
  RefreshCw,
  RotateCcw,
  Settings,
  Waves,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  ActiveFlowSession,
  ConnectionDiagnostics,
  ESP32StatusResponse,
} from '../types/esp32';
import {
  formatClockTime,
  formatDuration,
  formatFlowRate,
  formatLitres,
} from '../utils/flowLogic';

interface DashboardViewProps {
  latestStatus: ESP32StatusResponse | null;
  diagnostics: ConnectionDiagnostics;
  activeSession: ActiveFlowSession | null;
  onRetryConnection: () => void;
  onRequestReset: () => void;
  onGoToSettings: () => void;
  isRetrying: boolean;
  isResetting: boolean;
  resetFeedback: { ok: boolean; message: string } | null;
}

export function DashboardView({
  latestStatus,
  diagnostics,
  activeSession,
  onRetryConnection,
  onRequestReset,
  onGoToSettings,
  isRetrying,
  isResetting,
  resetFeedback,
}: DashboardViewProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!activeSession) return;
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [activeSession]);

  const isConnected = diagnostics.status === 'connected';
  const isUnconfigured = diagnostics.status === 'unconfigured';
  const isDisconnected = diagnostics.status === 'disconnected';
  const isFlowing = latestStatus?.waterFlowing === true;
  const wifiConnected = latestStatus?.wifi === true;

  const diagnosticStatusLabel =
    diagnostics.status === 'connected'
      ? 'CONNECTED'
      : diagnostics.status === 'connecting'
        ? 'CONNECTING'
        : diagnostics.status === 'unconfigured'
          ? 'NOT CONFIGURED'
          : 'CONNECTION UNAVAILABLE';

  const activeDurationLabel =
    isFlowing && activeSession
      ? formatDuration(Math.max(0, nowMs - activeSession.startTime))
      : null;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 text-balance">
            SMART WATER FLOW MONITOR
          </h1>
          <p className="text-sm sm:text-base text-slate-600 mt-1">
            Real-Time Water Usage &amp; Flow Monitoring
          </p>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {diagnostics.lastSuccessfulUpdate && (
            <span className="text-xs font-mono tabular-nums text-slate-500">
              Last updated: {formatClockTime(diagnostics.lastSuccessfulUpdate)}
            </span>
          )}
        </div>
      </div>

      {/* Unconfigured IP Callout */}
      {isUnconfigured && (
        <section
          aria-label="ESP32 Setup Required"
          className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-700 flex items-center justify-center shrink-0">
              <Settings className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Configure your ESP32 IP address
              </h2>
              <p className="text-sm text-slate-600 mt-0.5">
                Enter your ESP32 DevKit V1 local Wi-Fi IP address in Settings to start polling{' '}
                <span className="font-mono text-xs text-slate-800">/api/status</span>.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onGoToSettings}
            className="px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-sky-700 hover:bg-sky-800 rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            Open Settings
          </button>
        </section>
      )}

      {/* Unreachable / Disconnected Banner */}
      {isDisconnected && (
        <section
          role="alert"
          aria-label="ESP32 Disconnected"
          className="bg-rose-50/80 border border-rose-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
              <AlertCircle className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-rose-900">
                ESP32 DISCONNECTED
                {diagnostics.reconnectAttempts > 0
                  ? ` · Reconnecting automatically (attempt #${diagnostics.reconnectAttempts})`
                  : ''}
              </h2>
              <p className="text-sm text-rose-800 mt-0.5">
                {diagnostics.isMixedContentRisk
                  ? 'Browser blocked direct HTTP access from this HTTPS page (Mixed Content). Enter an HTTPS tunnel URL in Settings, run the local server with ALLOW_LOCAL_LAN_PROXY=true, or allow insecure content in your browser on the same Wi-Fi.'
                  : 'Unable to connect to ESP32. Check that the ESP32 and your device are connected to the same Wi-Fi network.'}
              </p>
              {latestStatus && diagnostics.lastSuccessfulUpdate && (
                <p className="text-xs font-mono tabular-nums text-rose-700 mt-1.5">
                  Showing last known values from {formatClockTime(diagnostics.lastSuccessfulUpdate)}
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onRetryConnection}
            disabled={isRetrying}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-rose-700 hover:bg-rose-800 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${isRetrying ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{isRetrying ? 'RETRYING...' : 'RETRY CONNECTION'}</span>
          </button>
        </section>
      )}

      {/* Reset feedback message */}
      {resetFeedback && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            resetFeedback.ok
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {resetFeedback.message}
        </div>
      )}

      {/* Card 2 — Water Flow Status (Most Visually Prominent Card) */}
      <section
        aria-label="Water Flow Status"
        data-testid="water-flow-status-card"
        className={`rounded-2xl border p-6 sm:p-8 transition-colors ${
          isFlowing
            ? 'bg-sky-50/90 border-sky-300'
            : 'bg-white border-slate-200'
        }`}
      >
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Water Flow Status
            </p>
            <div className="flex items-center gap-3.5">
              <div
                className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                  isFlowing ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-500'
                }`}
                aria-hidden="true"
              >
                {isFlowing ? <Waves className="w-6 h-6" /> : <Droplets className="w-6 h-6" />}
              </div>
              <div>
                <p
                  className={`text-2xl sm:text-4xl font-extrabold tracking-tight ${
                    isFlowing ? 'text-sky-950' : 'text-slate-900'
                  }`}
                >
                  {isFlowing ? 'WATER FLOWING' : 'NO WATER FLOW'}
                </p>
                <p className="text-sm text-slate-600 mt-1">
                  {latestStatus === null
                    ? 'Awaiting live status reading from ESP32'
                    : isFlowing
                      ? `Live flow detected by YF-S201 sensor${activeDurationLabel ? ` · Active for ${activeDurationLabel}` : ''}`
                      : 'Sensor idle · No flow detected'}
                </p>
              </div>
            </div>
          </div>

          {/* Live vs Inactive Flow Indicator */}
          <div className="md:w-72 shrink-0 space-y-2">
            <div className="flex items-center justify-between text-xs font-mono text-slate-600">
              <span>{isFlowing ? 'Flow Stream Active' : 'Flow Stream Inactive'}</span>
              <span className="tabular-nums font-semibold">
                {formatFlowRate(latestStatus?.flowRate ?? null)} L/min
              </span>
            </div>
            <div
              className={`relative h-3 w-full rounded-full overflow-hidden ${
                isFlowing ? 'bg-sky-200/80' : 'bg-slate-200'
              }`}
              aria-hidden="true"
            >
              {isFlowing ? (
                <>
                  <div className="absolute inset-y-0 left-0 w-1/2 rounded-full bg-sky-600 animate-water-stream" />
                  <div className="absolute inset-y-0 left-0 w-1/3 rounded-full bg-sky-400/80 animate-water-stream-delayed" />
                </>
              ) : (
                <div className="h-full w-full bg-slate-300/60" />
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Main Telemetry Grid: 1 col mobile, 2 col tablet, 3 col desktop */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
        {/* Card 1 — ESP32 Connection */}
        <article
          aria-label="ESP32 Connection"
          data-testid="card-esp32-connection"
          className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              ESP32 Connection
            </h2>
            <Activity className="w-4 h-4 text-slate-400" aria-hidden="true" />
          </div>

          <p
            className={`text-lg font-bold tracking-tight flex items-center gap-2 ${
              isConnected
                ? 'text-emerald-700'
                : diagnostics.status === 'connecting'
                  ? 'text-sky-700'
                  : 'text-rose-700'
            }`}
          >
            <span aria-hidden="true">●</span>
            <span>
              {isConnected
                ? 'CONNECTED'
                : diagnostics.status === 'connecting'
                  ? 'CONNECTING'
                  : diagnostics.reconnectAttempts > 0
                    ? 'RECONNECTING'
                    : 'DISCONNECTED'}
            </span>
          </p>

          <div className="mt-auto pt-3 border-t border-slate-100 flex items-baseline justify-between gap-2">
            <span className="text-xs text-slate-500">
              {isConnected && diagnostics.activeTransport
                ? `ESP32 IP (${diagnostics.activeTransport === 'relay' ? 'HTTPS Relay' : 'Direct'}):`
                : 'ESP32 IP:'}
            </span>
            <span className="text-sm font-mono font-semibold tabular-nums text-slate-900 truncate max-w-[180px]">
              {diagnostics.ip || 'Not configured'}
            </span>
          </div>
        </article>

        {/* Card 3 — Live Flow Rate */}
        <article
          aria-label="Live Flow Rate"
          data-testid="card-live-flow-rate"
          className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Live Flow Rate
            </h2>
            <Gauge className="w-4 h-4 text-slate-400" aria-hidden="true" />
          </div>

          <p className="text-3xl sm:text-4xl font-mono font-bold tabular-nums tracking-tight text-slate-900">
            {formatFlowRate(latestStatus?.flowRate ?? null)}{' '}
            <span className="text-sm font-medium text-slate-500">L/min</span>
          </p>

          <p className="text-xs text-slate-500 mt-auto pt-3 border-t border-slate-100">
            Direct sensor rate from <span className="font-mono">/api/status</span>
          </p>
        </article>

        {/* Card 4 — Total Water Usage */}
        <article
          aria-label="Total Water Usage"
          data-testid="card-total-usage"
          className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Total Water Usage
            </h2>
            <Droplets className="w-4 h-4 text-slate-400" aria-hidden="true" />
          </div>

          <p className="text-3xl sm:text-4xl font-mono font-bold tabular-nums tracking-tight text-slate-900">
            {formatLitres(latestStatus?.totalLitres ?? null)}{' '}
            <span className="text-sm font-medium text-slate-500">L</span>
          </p>

          <div className="mt-auto pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onRequestReset}
              disabled={isUnconfigured || isResetting}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 min-h-[44px] text-xs font-bold tracking-wide text-rose-700 bg-rose-50 hover:bg-rose-100 disabled:opacity-50 disabled:cursor-not-allowed rounded-xl transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isResetting ? 'RESETTING...' : 'RESET TOTAL USAGE'}</span>
            </button>
          </div>
        </article>

        {/* Card 5 — Current Session Usage */}
        <article
          aria-label="Current Session Usage"
          data-testid="card-session-usage"
          className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Current Session Usage
            </h2>
            <Waves className="w-4 h-4 text-slate-400" aria-hidden="true" />
          </div>

          <p className="text-3xl sm:text-4xl font-mono font-bold tabular-nums tracking-tight text-slate-900">
            {formatLitres(latestStatus?.sessionLitres ?? null)}{' '}
            <span className="text-sm font-medium text-slate-500">L</span>
          </p>

          <p className="text-xs text-slate-500 mt-auto pt-3 border-t border-slate-100">
            Current or most recent flow session
          </p>
        </article>

        {/* Card 6 — Wi-Fi */}
        <article
          aria-label="Wi-Fi Status"
          data-testid="card-wifi-status"
          className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4 sm:col-span-2 lg:col-span-2"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Wi-Fi
            </h2>
            {wifiConnected ? (
              <Wifi className="w-4 h-4 text-emerald-600" aria-hidden="true" />
            ) : (
              <WifiOff className="w-4 h-4 text-slate-400" aria-hidden="true" />
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <p
                className={`text-lg font-bold tracking-tight flex items-center gap-2 ${
                  wifiConnected ? 'text-emerald-700' : 'text-slate-700'
                }`}
              >
                <span aria-hidden="true">{wifiConnected ? '●' : '○'}</span>
                <span>{wifiConnected ? 'Wi-Fi Connected' : 'Wi-Fi Disconnected'}</span>
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {latestStatus === null
                  ? 'Waiting for ESP32 Wi-Fi telemetry flag'
                  : wifiConnected
                    ? 'ESP32 DevKit V1 is connected to local Wi-Fi'
                    : 'ESP32 reported Wi-Fi disconnected'}
              </p>
            </div>
            <div className="text-xs font-mono text-slate-500">
              Hardware: ESP32 DevKit V1 · YF-S201 (GPIO 27)
            </div>
          </div>
        </article>
      </div>

      {/* Dedicated Connection Diagnostics Section */}
      <section
        aria-label="Connection Diagnostics"
        data-testid="connection-diagnostics"
        className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900">Connection Diagnostics</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Live HTTP API health and local network troubleshooting
            </p>
          </div>
          <button
            type="button"
            onClick={onRetryConnection}
            disabled={isUnconfigured || isRetrying}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 disabled:opacity-50 rounded-xl transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${isRetrying ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>{isRetrying ? 'Checking...' : 'Retry Connection'}</span>
          </button>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 pt-4 text-sm">
          <div className="lg:col-span-2">
            <dt className="text-xs text-slate-500">ESP32 IP</dt>
            <dd className="font-mono font-semibold text-slate-900 mt-1 tabular-nums break-words">
              {diagnostics.ip || 'Not set'}
            </dd>
          </div>
          <div className="lg:col-span-5">
            <dt className="text-xs text-slate-500">API</dt>
            <dd className="font-mono text-xs sm:text-sm text-slate-800 mt-1 break-words">
              {diagnostics.apiUrl || 'Not set'}
            </dd>
          </div>
          <div className="lg:col-span-3">
            <dt className="text-xs text-slate-500">Status</dt>
            <dd
              className={`font-mono font-semibold mt-1 ${
                isConnected
                  ? 'text-emerald-700'
                  : diagnostics.status === 'connecting'
                    ? 'text-sky-700'
                    : 'text-rose-700'
              }`}
            >
              {diagnosticStatusLabel}
            </dd>
          </div>
          <div className="lg:col-span-2">
            <dt className="text-xs text-slate-500">Last Update</dt>
            <dd className="font-mono tabular-nums text-slate-900 mt-1">
              {formatClockTime(diagnostics.lastSuccessfulUpdate)}
            </dd>
          </div>
        </dl>

        {diagnostics.lastError && (
          <div className="mt-4 pt-4 border-t border-slate-100 space-y-1.5">
            <p className="text-xs font-semibold text-rose-700">
              Error: <span className="font-mono">{diagnostics.lastError}</span>
              {diagnostics.errorCategory ? ` (${diagnostics.errorCategory})` : ''}
            </p>
            <p className="text-xs text-slate-600 leading-relaxed">
              {diagnostics.troubleshootingHint ||
                'Make sure your phone/computer and ESP32 are connected to the same Wi-Fi network.'}
            </p>
            {diagnostics.reconnectAttempts > 0 && (
              <p className="text-xs font-mono text-slate-500">
                Auto-reconnect active · Retry attempt #{diagnostics.reconnectAttempts}
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
