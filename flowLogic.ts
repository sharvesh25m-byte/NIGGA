import type {
  ActiveFlowSession,
  ESP32StatusResponse,
  FlowSessionRecord,
  NotificationKind,
} from '../types/esp32';

export interface HostValidationResult {
  valid: boolean;
  host: string;
  protocol: 'http:' | 'https:';
  error: string | null;
}

export interface ClassifiedError {
  rawMessage: string;
  category: string;
  troubleshootingHint: string;
  isMixedContentRisk: boolean;
}

export interface FlowTransitionEvent {
  kind: NotificationKind;
  title: string;
  message: string;
  detail?: string;
}

export interface FlowTransitionOutput {
  nextActiveSession: ActiveFlowSession | null;
  completedSession: FlowSessionRecord | null;
  notification: FlowTransitionEvent | null;
}

const IPV4_REGEX = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::(\d{1,5}))?$/;
const LOCALHOST_REGEX = /^localhost(?::(\d{1,5}))?$/i;
const DOMAIN_OR_HOST_REGEX =
  /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+(?::(\d{1,5}))?$/;

/**
 * Normalizes and validates an ESP32 IP address, local hostname, or HTTPS tunnel URL.
 * Preserves `https://` when entered (for Cloudflare Tunnel / ngrok / TLS reverse proxies)
 * and defaults to `http://` for plain local IPs like `10.171.152.139`.
 */
export function validateEsp32Host(rawInput: string): HostValidationResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return {
      valid: false,
      host: '',
      protocol: 'http:',
      error: 'Enter your ESP32 IP address (e.g. 10.171.152.139) or HTTPS endpoint URL.',
    };
  }

  const isHttpsExplicit = /^https:\/\//i.test(trimmed);
  const protocol: 'http:' | 'https:' = isHttpsExplicit ? 'https:' : 'http:';
  const withoutProtocol = trimmed.replace(/^https?:\/\//i, '');
  const hostOnly = withoutProtocol.split('/')[0].trim();

  if (!hostOnly) {
    return {
      valid: false,
      host: '',
      protocol,
      error: 'Invalid IP address',
    };
  }

  const normalizedStored = isHttpsExplicit ? `https://${hostOnly}` : hostOnly;

  const ipv4Match = hostOnly.match(IPV4_REGEX);
  if (ipv4Match) {
    const octets = [ipv4Match[1], ipv4Match[2], ipv4Match[3], ipv4Match[4]].map(Number);
    const port = ipv4Match[5] ? Number(ipv4Match[5]) : null;
    const octetsValid = octets.every((octet) => Number.isInteger(octet) && octet >= 0 && octet <= 255);
    const portValid = port === null || (Number.isInteger(port) && port >= 1 && port <= 65535);

    if (!octetsValid || !portValid) {
      return {
        valid: false,
        host: normalizedStored,
        protocol,
        error: 'Invalid IP address: each octet must be between 0 and 255.',
      };
    }

    return { valid: true, host: normalizedStored, protocol, error: null };
  }

  const localhostMatch = hostOnly.match(LOCALHOST_REGEX);
  if (localhostMatch) {
    const port = localhostMatch[1] ? Number(localhostMatch[1]) : null;
    const portValid = port === null || (Number.isInteger(port) && port >= 1 && port <= 65535);
    if (portValid) {
      return { valid: true, host: normalizedStored, protocol, error: null };
    }
  }

  const hostMatch = hostOnly.match(DOMAIN_OR_HOST_REGEX);
  if (hostMatch) {
    const port = hostMatch[1] ? Number(hostMatch[1]) : null;
    const portValid = port === null || (Number.isInteger(port) && port >= 1 && port <= 65535);
    if (portValid) {
      return { valid: true, host: normalizedStored, protocol, error: null };
    }
  }

  return {
    valid: false,
    host: normalizedStored,
    protocol,
    error: 'Invalid IP address or URL format. Example: 10.171.152.139 or https://esp32.example.com',
  };
}

/**
 * Returns true if the input points to a private RFC1918 LAN IP or .local mDNS host.
 */
export function isPrivateLanTarget(rawInput: string): boolean {
  const withoutProtocol = rawInput.trim().replace(/^https?:\/\//i, '');
  const hostPort = withoutProtocol.split('/')[0].trim();
  const hostname = hostPort.split(':')[0].toLowerCase();

  if (hostname.endsWith('.local')) return true;

  const ipv4Match = hostname.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ipv4Match) return false;
  const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];

  return (
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

/**
 * Constructs the ESP32 endpoint URL, preserving https:// when provided
 * and defaulting to http:// for local ESP32 IPs.
 */
export function buildEndpointUrl(hostInput: string, apiPath: '/api/status' | '/api/reset'): string {
  const trimmed = hostInput.trim();
  if (!trimmed) return '';

  const isHttps = /^https:\/\//i.test(trimmed);
  const withoutProtocol = trimmed.replace(/^https?:\/\//i, '');
  const hostOnly = withoutProtocol.split('/')[0].replace(/\/+$/, '');
  if (!hostOnly) return '';

  return `${isHttps ? 'https' : 'http'}://${hostOnly}${apiPath}`;
}

export function buildStatusUrl(host: string): string {
  return buildEndpointUrl(host, '/api/status');
}

export function buildResetUrl(host: string): string {
  return buildEndpointUrl(host, '/api/reset');
}

/**
 * Validates and parses the JSON response from GET /api/status.
 */
export function parseESP32StatusPayload(payload: unknown): ESP32StatusResponse {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Invalid JSON response from ESP32: expected an object.');
  }

  const data = payload as Record<string, unknown>;

  if (typeof data.waterFlowing !== 'boolean') {
    throw new Error('Invalid ESP32 response: "waterFlowing" must be a boolean.');
  }
  if (typeof data.flowRate !== 'number' || !Number.isFinite(data.flowRate)) {
    throw new Error('Invalid ESP32 response: "flowRate" must be a finite number.');
  }
  if (typeof data.totalLitres !== 'number' || !Number.isFinite(data.totalLitres)) {
    throw new Error('Invalid ESP32 response: "totalLitres" must be a finite number.');
  }
  if (typeof data.sessionLitres !== 'number' || !Number.isFinite(data.sessionLitres)) {
    throw new Error('Invalid ESP32 response: "sessionLitres" must be a finite number.');
  }
  if (typeof data.wifi !== 'boolean') {
    throw new Error('Invalid ESP32 response: "wifi" must be a boolean.');
  }

  return {
    waterFlowing: data.waterFlowing,
    flowRate: Math.max(0, data.flowRate),
    totalLitres: Math.max(0, data.totalLitres),
    sessionLitres: Math.max(0, data.sessionLitres),
    wifi: data.wifi,
  };
}

/**
 * Classifies fetch/network/CORS/mixed-content errors into actionable diagnostics.
 */
export function classifyConnectionError(
  err: unknown,
  pageProtocol: string = typeof window !== 'undefined' ? window.location.protocol : 'http:',
  targetUrl: string = ''
): ClassifiedError {
  const rawMessage = err instanceof Error ? err.message : String(err || 'Unknown error');
  const lower = rawMessage.toLowerCase();

  if ((err instanceof Error && err.name === 'AbortError') || lower.includes('esp32_timeout') || lower.includes('timed out')) {
    return {
      rawMessage: rawMessage || 'Request timed out',
      category: 'ESP32 unreachable (request timed out)',
      troubleshootingHint:
        'The ESP32 did not respond before the timeout. If it worked yesterday: (1) check the ESP32 Serial Monitor/display because its Wi-Fi IP may have changed after a reboot, (2) if using a Cloudflare Tunnel, check that cloudflared is still running and paste the new https://...trycloudflare.com URL, or (3) confirm your Wi-Fi router/hotspot does not have AP/Client Isolation enabled.',
      isMixedContentRisk: false,
    };
  }

  if (lower.includes('invalid ip') || lower.includes('invalid json') || lower.includes('invalid esp32 response')) {
    return {
      rawMessage,
      category: lower.includes('invalid ip') ? 'Invalid IP address' : 'Invalid ESP32 API response',
      troubleshootingHint:
        'Verify the ESP32 firmware returns valid JSON at GET /api/status.',
      isMixedContentRisk: false,
    };
  }

  if (lower.includes('cloud server cannot reach private') || lower.includes('private_lan_isolated')) {
    return {
      rawMessage: 'Browser blocked HTTP Mixed Content and cloud relay cannot reach private Wi-Fi IP',
      category: 'HTTPS Mixed Content + Cloud-to-LAN isolation',
      troubleshootingHint:
        'Use an HTTPS tunnel URL (e.g. cloudflared tunnel --url http://YOUR_ESP32_IP -> https://...trycloudflare.com), or run the app locally on your Wi-Fi with ALLOW_LOCAL_LAN_PROXY=true.',
      isMixedContentRisk: true,
    };
  }

  if (lower.includes('http error') || lower.includes('status ')) {
    return {
      rawMessage,
      category: 'ESP32 HTTP error',
      troubleshootingHint:
        'The ESP32 responded with an unexpected HTTP status code. Check that /api/status is registered on the ESP32 server.',
      isMixedContentRisk: false,
    };
  }

  const isHttpsPage = pageProtocol === 'https:';
  const isHttpTarget = targetUrl ? targetUrl.startsWith('http://') : true;
  const isNetworkOrCors =
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('load failed') ||
    lower.includes('cors');

  if (isNetworkOrCors && isHttpsPage && isHttpTarget) {
    return {
      rawMessage,
      category: 'Mixed Content or CORS block (HTTPS → HTTP)',
      troubleshootingHint:
        'This HTTPS page cannot directly fetch an HTTP local IP due to browser Mixed Content security. Use an HTTPS tunnel URL (https://...) for your ESP32, run the app locally on your Wi-Fi with ALLOW_LOCAL_LAN_PROXY=true, or enable Insecure Content for this site in browser settings while on the same Wi-Fi.',
      isMixedContentRisk: true,
    };
  }

  if (isNetworkOrCors) {
    return {
      rawMessage,
      category: 'CORS error / ESP32 unreachable',
      troubleshootingHint:
        'Make sure your phone/computer and ESP32 are connected to the same Wi-Fi network, and ensure the ESP32 HTTP server sends "Access-Control-Allow-Origin: *" headers (or switch Connection Mode to Server Relay).',
      isMixedContentRisk: false,
    };
  }

  return {
    rawMessage,
    category: 'Network unavailable',
    troubleshootingHint:
      'Make sure your phone/computer and ESP32 are connected to the same Wi-Fi network.',
    isMixedContentRisk: false,
  };
}

/**
 * Pure state machine evaluating waterFlowing transitions.
 * Emits notifications ONLY on state changes (false -> true, true -> false).
 */
export function evaluateFlowTransition(
  prevFlowing: boolean | null,
  nextStatus: ESP32StatusResponse,
  activeSession: ActiveFlowSession | null,
  nowMs: number
): FlowTransitionOutput {
  const isFlowing = nextStatus.waterFlowing;

  if (prevFlowing === false && isFlowing === true) {
    const newSession: ActiveFlowSession = {
      id: `session_${nowMs}`,
      startTime: nowMs,
      initialTotalLitres: nextStatus.totalLitres,
    };
    return {
      nextActiveSession: newSession,
      completedSession: null,
      notification: {
        kind: 'flow_started',
        title: 'Water Flow Started',
        message: 'Water flow has been detected.',
      },
    };
  }

  if (prevFlowing === null && isFlowing === true) {
    const newSession: ActiveFlowSession = activeSession ?? {
      id: `session_${nowMs}`,
      startTime: nowMs,
      initialTotalLitres: nextStatus.totalLitres,
    };
    return {
      nextActiveSession: newSession,
      completedSession: null,
      notification: null,
    };
  }

  if (prevFlowing === true && isFlowing === false) {
    const startTime = activeSession ? activeSession.startTime : nowMs;
    const durationMs = Math.max(0, nowMs - startTime);
    const waterUsedLitres = nextStatus.sessionLitres;
    const durationMinutes = durationMs / 60000;
    const averageFlowRate =
      durationMinutes > 0 && waterUsedLitres > 0
        ? Number((waterUsedLitres / durationMinutes).toFixed(2))
        : 0;

    const completedSession: FlowSessionRecord = {
      id: activeSession ? activeSession.id : `session_${nowMs}`,
      startTime,
      endTime: nowMs,
      durationMs,
      waterUsedLitres,
      averageFlowRate,
    };

    return {
      nextActiveSession: null,
      completedSession,
      notification: {
        kind: 'flow_stopped',
        title: 'Water Flow Stopped',
        message: 'Water flow has stopped.',
        detail: `Water used during this session: ${formatLitres(waterUsedLitres)} L`,
      },
    };
  }

  return {
    nextActiveSession: isFlowing ? activeSession : null,
    completedSession: null,
    notification: null,
  };
}

export function formatFlowRate(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return value.toFixed(2);
}

export function formatLitres(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return '—';
  return value.toFixed(3);
}

export function formatDuration(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.round(durationMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours} hr ${minutes} min ${seconds} sec`;
  }
  if (minutes > 0) {
    return `${minutes} min ${seconds} sec`;
  }
  return `${seconds} sec`;
}

export function formatClockTime(timestampMs: number | null): string {
  if (!timestampMs) return 'Never';
  return new Date(timestampMs).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatDateTime(timestampMs: number): string {
  return new Date(timestampMs).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}
