import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Cpu,
  ShieldCheck,
  Wifi,
  XCircle,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { ESP32ConnectionTestResult } from '../services/esp32Api';
import type { AppSettings, ConnectionMode, PollingIntervalMs } from '../types/esp32';
import { buildStatusUrl, formatFlowRate, formatLitres, validateEsp32Host } from '../utils/flowLogic';

interface SettingsViewProps {
  settings: AppSettings;
  onSaveSettings: (nextSettings: AppSettings) => void;
  onTestConnection: (ip: string) => Promise<ESP32ConnectionTestResult>;
}

const POLLING_OPTIONS: { value: PollingIntervalMs; label: string }[] = [
  { value: 1000, label: '1 second' },
  { value: 2000, label: '2 seconds' },
  { value: 5000, label: '5 seconds' },
];

const CONNECTION_MODES: { value: ConnectionMode; label: string; hint: string }[] = [
  {
    value: 'auto',
    label: 'Auto (Recommended)',
    hint: 'Uses HTTPS directly for tunnel URLs, or tries the same-origin server relay before direct HTTP on HTTPS pages.',
  },
  {
    value: 'relay',
    label: 'Server Relay',
    hint: 'Routes requests through /api/esp32/* on the app server (eliminates browser Mixed Content and CORS issues).',
  },
  {
    value: 'direct',
    label: 'Direct Browser',
    hint: 'Connects directly from your browser to the ESP32 URL (requires HTTPS or browser Insecure Content permission).',
  },
];

export function SettingsView({
  settings,
  onSaveSettings,
  onTestConnection,
}: SettingsViewProps) {
  const [ipInput, setIpInput] = useState(settings.esp32Ip);
  const [ipError, setIpError] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<ESP32ConnectionTestResult | null>(null);
  const [diagnosticsExpanded, setDiagnosticsExpanded] = useState(false);
  const [httpsGuideExpanded, setHttpsGuideExpanded] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      // Clipboard API unavailable
    }
  };

  const previewValidation = validateEsp32Host(ipInput);
  const generatedStatusUrl = previewValidation.valid
    ? buildStatusUrl(previewValidation.host)
    : ipInput.trim()
      ? buildStatusUrl(ipInput.trim())
      : '';

  const isHttpsPage =
    typeof window !== 'undefined' && window.location.protocol === 'https:';

  const handleSave = (e: FormEvent) => {
    e.preventDefault();
    setSaveNotice(null);

    const validation = validateEsp32Host(ipInput);
    if (!validation.valid) {
      setIpError(validation.error);
      return;
    }

    setIpError(null);
    setIpInput(validation.host);
    onSaveSettings({
      ...settings,
      esp32Ip: validation.host,
    });
    setSaveNotice(`Saved ESP32 target (${validation.host}) to browser local storage.`);
  };

  const handleTest = async () => {
    setSaveNotice(null);
    const validation = validateEsp32Host(ipInput);
    if (!validation.valid) {
      setIpError(validation.error);
      setTestResult({
        ok: false,
        apiUrl: generatedStatusUrl,
        latencyMs: 0,
        error: {
          rawMessage: validation.error || 'Invalid IP address',
          category: 'Invalid IP address',
          troubleshootingHint:
            'Enter a valid local IPv4 address (e.g. 10.171.152.139) or HTTPS endpoint URL.',
          isMixedContentRisk: false,
        },
      });
      setDiagnosticsExpanded(true);
      return;
    }

    setIpError(null);
    setIsTesting(true);
    try {
      const result = await onTestConnection(validation.host);
      setTestResult(result);
      if (!result.ok) {
        setDiagnosticsExpanded(true);
        if (result.error?.isMixedContentRisk) {
          setHttpsGuideExpanded(true);
        }
      }
    } finally {
      setIsTesting(false);
    }
  };

  const activeModeHint =
    CONNECTION_MODES.find((m) => m.value === settings.connectionMode)?.hint ?? '';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">Settings</h1>
        <p className="text-sm text-slate-600 mt-1">
          Configure your ESP32 Wi-Fi IP or HTTPS endpoint, connection mode, polling rate, and flow
          alerts
        </p>
      </div>

      {/* ESP32 IP Configuration */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <h2 className="text-base font-bold text-slate-900">ESP32 IP Configuration</h2>
        <p className="text-sm text-slate-600 mt-1">
          Enter your ESP32 local Wi-Fi IP address (e.g.{' '}
          <span className="font-mono text-xs text-slate-800">10.171.152.139</span>) or an HTTPS
          tunnel URL (e.g.{' '}
          <span className="font-mono text-xs text-slate-800">
            https://esp32-water.trycloudflare.com
          </span>
          ).
        </p>

        <form onSubmit={handleSave} className="mt-5 space-y-4">
          <div>
            <label htmlFor="esp32-ip-input" className="block text-sm font-semibold text-slate-800">
              ESP32 IP Address
            </label>
            <input
              id="esp32-ip-input"
              type="text"
              value={ipInput}
              onChange={(e) => {
                setIpInput(e.target.value);
                setIpError(null);
                setSaveNotice(null);
              }}
              placeholder="10.171.152.139"
              className="mt-1.5 w-full sm:max-w-md px-3.5 py-2.5 min-h-[44px] font-mono text-sm text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-2 focus:outline-offset-0 focus:outline-sky-600"
            />
            {ipError && (
              <p className="text-xs font-medium text-rose-700 mt-1.5" role="alert">
                {ipError}
              </p>
            )}
            {generatedStatusUrl && (
              <p className="text-xs text-slate-500 mt-2">
                Endpoint URL:{' '}
                <span className="font-mono font-medium text-slate-800 break-all">
                  {generatedStatusUrl}
                </span>
              </p>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-1">
            <button
              type="submit"
              className="px-5 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-colors whitespace-nowrap"
            >
              SAVE
            </button>
            <button
              type="button"
              onClick={handleTest}
              disabled={isTesting}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] text-sm font-semibold text-sky-900 bg-sky-50 border border-sky-200 hover:bg-sky-100 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap"
            >
              <Wifi className="w-4 h-4" aria-hidden="true" />
              <span>{isTesting ? 'TESTING...' : 'TEST CONNECTION'}</span>
            </button>
          </div>

          {saveNotice && (
            <p className="text-xs font-medium text-emerald-700" role="status">
              {saveNotice}
            </p>
          )}
        </form>

        {/* HTTPS Mixed Content Guidance & Copyable Setup Guide */}
        {isHttpsPage && (
          <div className="mt-5 rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-sky-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="text-xs text-slate-700 leading-relaxed">
                  <p className="font-semibold text-slate-900">
                    HTTPS to Local ESP32 Connection Options
                  </p>
                  <p className="mt-0.5">
                    Browsers block direct <span className="font-mono">http://</span> requests from{' '}
                    <span className="font-mono">https://</span> pages (Mixed Content), and a cloud
                    server cannot reach a private Wi-Fi IP directly.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-expanded={httpsGuideExpanded}
                onClick={() => setHttpsGuideExpanded((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors shrink-0"
              >
                <span>Setup Guide</span>
                {httpsGuideExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
            </div>

            {httpsGuideExpanded && (
              <div className="pt-3 border-t border-slate-200 space-y-3 text-xs text-slate-700">
                <div className="space-y-1.5">
                  <p className="font-semibold text-slate-900">
                    Option 1 (Fastest on HTTPS): Use a free Cloudflare HTTPS Tunnel on your Wi-Fi
                  </p>
                  <p>
                    Run this command on any computer on the same Wi-Fi as your ESP32, then paste the
                    generated <span className="font-mono">https://...trycloudflare.com</span> URL
                    above:
                  </p>
                  <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2 font-mono text-[11px] text-slate-900">
                    <span className="break-all">
                      {`cloudflared tunnel --url http://${
                        previewValidation.valid && !previewValidation.host.startsWith('https://')
                          ? previewValidation.host
                          : '10.171.152.139'
                      }`}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy(
                          'tunnel',
                          `cloudflared tunnel --url http://${
                            previewValidation.valid && !previewValidation.host.startsWith('https://')
                              ? previewValidation.host
                              : '10.171.152.139'
                          }`
                        )
                      }
                      aria-label="Copy Cloudflare tunnel command"
                      className="inline-flex items-center gap-1 px-2 py-1 text-slate-600 hover:text-slate-900 rounded shrink-0"
                    >
                      {copiedId === 'tunnel' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{copiedId === 'tunnel' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="font-semibold text-slate-900">
                    Option 2: Run the local server on your Wi-Fi (Server Relay)
                  </p>
                  <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-lg px-3 py-2 font-mono text-[11px] text-slate-900">
                    <span className="break-all">ALLOW_LOCAL_LAN_PROXY=true npm run dev</span>
                    <button
                      type="button"
                      onClick={() =>
                        handleCopy('local', 'ALLOW_LOCAL_LAN_PROXY=true npm run dev')
                      }
                      aria-label="Copy local server command"
                      className="inline-flex items-center gap-1 px-2 py-1 text-slate-600 hover:text-slate-900 rounded shrink-0"
                    >
                      {copiedId === 'local' ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{copiedId === 'local' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <p className="font-semibold text-slate-900">
                    Option 3: Direct browser access (Standalone tab + Insecure Content)
                  </p>
                  <p>
                    Open this app directly in its own browser tab (outside an iframe), allow{' '}
                    <strong>Insecure content</strong> in browser Site Settings, and include{' '}
                    <span className="font-mono">Access-Control-Allow-Origin: *</span> and{' '}
                    <span className="font-mono">Access-Control-Allow-Private-Network: true</span> in
                    your ESP32 HTTP responses.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Test Connection Output & Expandable Diagnostics */}
        {testResult && (
          <div
            data-testid="test-connection-result"
            className={`mt-5 rounded-xl border p-4 ${
              testResult.ok
                ? 'bg-emerald-50/70 border-emerald-200'
                : 'bg-rose-50/70 border-rose-200'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-2.5">
                {testResult.ok ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" aria-hidden="true" />
                ) : (
                  <XCircle className="w-5 h-5 text-rose-700 shrink-0" aria-hidden="true" />
                )}
                <div>
                  <p
                    className={`text-sm font-bold ${
                      testResult.ok ? 'text-emerald-900' : 'text-rose-900'
                    }`}
                  >
                    {testResult.ok ? 'ESP32 Connected' : 'ESP32 Connection Unavailable'}
                  </p>
                  <p className="text-xs font-mono text-slate-600 mt-0.5 break-all">
                    {testResult.apiUrl}
                    {testResult.ok
                      ? ` · ${testResult.latencyMs} ms (${testResult.transport === 'relay' ? 'Server Relay' : 'Direct'})`
                      : ''}
                  </p>
                </div>
              </div>

              <button
                type="button"
                aria-expanded={diagnosticsExpanded}
                onClick={() => setDiagnosticsExpanded((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-semibold text-slate-700 bg-white/80 hover:bg-white border border-slate-200 rounded-lg transition-colors self-start sm:self-auto"
              >
                <span>Diagnostics</span>
                {diagnosticsExpanded ? (
                  <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
            </div>

            {diagnosticsExpanded && (
              <div className="mt-3 pt-3 border-t border-slate-200/80 text-xs space-y-1.5">
                {testResult.ok && testResult.status ? (
                  <div className="font-mono text-slate-700 space-y-1">
                    <p>
                      Flow: {testResult.status.waterFlowing ? 'WATER FLOWING' : 'NO WATER FLOW'} ·
                      Rate: {formatFlowRate(testResult.status.flowRate)} L/min
                    </p>
                    <p>
                      Total: {formatLitres(testResult.status.totalLitres)} L · Session:{' '}
                      {formatLitres(testResult.status.sessionLitres)} L · Wi-Fi:{' '}
                      {testResult.status.wifi ? 'Connected' : 'Disconnected'}
                    </p>
                  </div>
                ) : (
                  testResult.error && (
                    <div className="space-y-1 text-rose-900">
                      <p>
                        <span className="font-semibold">Error:</span>{' '}
                        <span className="font-mono">{testResult.error.rawMessage}</span>
                      </p>
                      <p>
                        <span className="font-semibold">Diagnosis:</span>{' '}
                        {testResult.error.category}
                      </p>
                      <p className="text-slate-700 leading-relaxed">
                        {testResult.error.troubleshootingHint}
                      </p>
                    </div>
                  )
                )}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Connection Mode & Polling Interval */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
          <h2 className="text-base font-bold text-slate-900">Connection Mode</h2>
          <p className="text-sm text-slate-600 mt-1">
            Choose how the app routes requests to your ESP32.
          </p>

          <div
            role="radiogroup"
            aria-label="Connection mode"
            className="mt-4 grid grid-cols-3 gap-2 p-1 bg-slate-100 rounded-xl"
          >
            {CONNECTION_MODES.map((option) => {
              const selected = settings.connectionMode === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() =>
                    onSaveSettings({
                      ...settings,
                      connectionMode: option.value,
                    })
                  }
                  className={`py-2.5 px-2 min-h-[44px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap truncate ${
                    selected
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {option.label.replace(' (Recommended)', '')}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-slate-500 mt-3 leading-relaxed">{activeModeHint}</p>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
          <h2 className="text-base font-bold text-slate-900">Polling Interval</h2>
          <p className="text-sm text-slate-600 mt-1">
            How often the app requests <span className="font-mono text-xs">GET /api/status</span>.
          </p>

          <div
            role="radiogroup"
            aria-label="Polling interval"
            className="mt-4 grid grid-cols-3 gap-2 p-1 bg-slate-100 rounded-xl"
          >
            {POLLING_OPTIONS.map((option) => {
              const selected = settings.pollingIntervalMs === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() =>
                    onSaveSettings({
                      ...settings,
                      pollingIntervalMs: option.value,
                    })
                  }
                  className={`py-2.5 px-3 min-h-[44px] text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                    selected
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Notification Toggles */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <h2 className="text-base font-bold text-slate-900">Notifications</h2>
        <p className="text-sm text-slate-600 mt-1">
          Receive in-app toast and history alerts when water flow state changes.
        </p>

        <div className="mt-4 divide-y divide-slate-100">
          <label className="flex items-center justify-between gap-4 py-3 min-h-[48px] cursor-pointer">
            <div>
              <span className="block text-sm font-semibold text-slate-900">
                Flow Started Notifications
              </span>
              <span className="block text-xs text-slate-500">
                Alert when flow changes from idle to active
              </span>
            </div>
            <input
              type="checkbox"
              checked={settings.notifyFlowStarted}
              onChange={(e) =>
                onSaveSettings({
                  ...settings,
                  notifyFlowStarted: e.target.checked,
                })
              }
              className="w-5 h-5 accent-sky-700 rounded cursor-pointer shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-4 py-3 min-h-[48px] cursor-pointer">
            <div>
              <span className="block text-sm font-semibold text-slate-900">
                Flow Stopped Notifications
              </span>
              <span className="block text-xs text-slate-500">
                Alert with session water usage when flow stops
              </span>
            </div>
            <input
              type="checkbox"
              checked={settings.notifyFlowStopped}
              onChange={(e) =>
                onSaveSettings({
                  ...settings,
                  notifyFlowStopped: e.target.checked,
                })
              }
              className="w-5 h-5 accent-sky-700 rounded cursor-pointer shrink-0"
            />
          </label>
        </div>
      </section>

      {/* Hardware Wiring Reference */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
        <div className="flex items-center gap-2.5">
          <Cpu className="w-4 h-4 text-slate-500" aria-hidden="true" />
          <h2 className="text-base font-bold text-slate-900">Hardware Pinout Reference</h2>
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4 text-sm">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <dt className="text-xs text-slate-500">Controller</dt>
            <dd className="font-semibold text-slate-900 mt-0.5">ESP32 DevKit V1</dd>
            <dd className="text-xs font-mono text-slate-500 mt-1">
              HTTP API (/api/status, /api/reset)
            </dd>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <dt className="text-xs text-slate-500">Water Flow Sensor</dt>
            <dd className="font-semibold text-slate-900 mt-0.5">YF-S201</dd>
            <dd className="text-xs font-mono text-slate-500 mt-1">Signal → GPIO 27</dd>
          </div>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100">
            <dt className="text-xs text-slate-500">Alarm Output</dt>
            <dd className="font-semibold text-slate-900 mt-0.5">Active Buzzer</dd>
            <dd className="text-xs font-mono text-slate-500 mt-1">
              Positive → GPIO 25 · Negative → GND
            </dd>
          </div>
        </dl>
      </section>
    </div>
  );
}
