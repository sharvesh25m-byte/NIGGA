import type { ConnectionMode, ESP32StatusResponse } from '../types/esp32';
import {
  buildResetUrl,
  buildStatusUrl,
  classifyConnectionError,
  type ClassifiedError,
  parseESP32StatusPayload,
  validateEsp32Host,
} from '../utils/flowLogic';

export class ESP32ApiError extends Error {
  public readonly classified: ClassifiedError;
  public readonly apiUrl: string;

  constructor(classified: ClassifiedError, apiUrl: string) {
    super(classified.rawMessage);
    this.name = 'ESP32ApiError';
    this.classified = classified;
    this.apiUrl = apiUrl;
  }
}

export interface ESP32StatusFetchResult {
  status: ESP32StatusResponse;
  transport: 'direct' | 'relay';
  apiUrl: string;
}

export interface ESP32ConnectionTestResult {
  ok: boolean;
  apiUrl: string;
  transport?: 'direct' | 'relay';
  latencyMs: number;
  status?: ESP32StatusResponse;
  error?: ClassifiedError;
}

async function fetchWithTimeout(url: string, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      method: 'GET',
      mode: 'cors',
      cache: 'no-store',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchSameOriginRelay(
  endpoint: '/api/esp32/status' | '/api/esp32/reset',
  targetHost: string,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs + 1500);
  const relayUrl = `${endpoint}?target=${encodeURIComponent(targetHost)}`;

  try {
    return await fetch(relayUrl, {
      method: 'GET',
      cache: 'no-store',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function tryDirectStatus(apiUrl: string, timeoutMs: number): Promise<ESP32StatusResponse> {
  const response = await fetchWithTimeout(apiUrl, timeoutMs);
  if (!response.ok) {
    throw new Error(`HTTP error status ${response.status} ${response.statusText}`.trim());
  }
  const payload: unknown = await response.json();
  return parseESP32StatusPayload(payload);
}

async function tryRelayStatus(
  targetHost: string,
  timeoutMs: number
): Promise<{ status: ESP32StatusResponse; code?: string }> {
  const response = await fetchSameOriginRelay('/api/esp32/status', targetHost, timeoutMs);
  let body: Record<string, unknown> | null = null;
  try {
    body = (await response.json()) as Record<string, unknown>;
  } catch {
    body = null;
  }

  if (!response.ok) {
    const code = typeof body?.code === 'string' ? body.code : undefined;
    const message =
      typeof body?.error === 'string'
        ? body.error
        : `HTTP error status ${response.status} ${response.statusText}`.trim();
    const error = new Error(code ? `${code}: ${message}` : message);
    throw error;
  }

  return { status: parseESP32StatusPayload(body) };
}

/**
 * Fetches live sensor status from the ESP32 using Direct HTTP/HTTPS or Same-Origin Relay.
 * In `auto` mode:
 * - On HTTPS pages targeting an HTTP ESP32, tries the HTTPS same-origin relay first to avoid
 *   browser Mixed Content / CORS blocking, and falls back to direct if needed.
 * - On HTTPS endpoints (e.g. Cloudflare Tunnel / ngrok) or HTTP pages, tries direct first and
 *   falls back to the same-origin relay if browser CORS blocks the request.
 */
export async function getESP32Status(
  ipInput: string,
  mode: ConnectionMode = 'auto',
  timeoutMs: number = 5000
): Promise<ESP32StatusFetchResult> {
  const validation = validateEsp32Host(ipInput);
  const apiUrl = buildStatusUrl(validation.host || ipInput);

  if (!validation.valid) {
    const classified = classifyConnectionError(
      new Error(validation.error || 'Invalid IP address'),
      typeof window !== 'undefined' ? window.location.protocol : 'http:',
      apiUrl
    );
    throw new ESP32ApiError(classified, apiUrl);
  }

  const pageProtocol = typeof window !== 'undefined' ? window.location.protocol : 'http:';
  const isHttpsPage = pageProtocol === 'https:';
  const isHttpTarget = validation.protocol === 'http:';

  if (mode === 'direct') {
    try {
      const status = await tryDirectStatus(apiUrl, timeoutMs);
      return { status, transport: 'direct', apiUrl };
    } catch (err) {
      throw new ESP32ApiError(classifyConnectionError(err, pageProtocol, apiUrl), apiUrl);
    }
  }

  if (mode === 'relay') {
    try {
      const result = await tryRelayStatus(validation.host, timeoutMs);
      return { status: result.status, transport: 'relay', apiUrl };
    } catch (err) {
      throw new ESP32ApiError(classifyConnectionError(err, pageProtocol, apiUrl), apiUrl);
    }
  }

  // Auto mode: choose safest HTTPS-compatible path first.
  // Note: http://localhost and http://127.0.0.1 are trustworthy origins in browsers (no Mixed Content),
  // so only non-loopback http:// targets on https:// pages need the same-origin relay first.
  const isLoopbackTarget =
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(apiUrl);
  const preferRelayFirst = isHttpsPage && isHttpTarget && !isLoopbackTarget;

  if (preferRelayFirst) {
    try {
      const result = await tryRelayStatus(validation.host, timeoutMs);
      return { status: result.status, transport: 'relay', apiUrl };
    } catch (relayErr) {
      const relayMsg = relayErr instanceof Error ? relayErr.message : String(relayErr);
      // If the relay is isolated from private LAN or unavailable, test direct once in case
      // the user allowed Insecure Content in their browser on the same Wi-Fi.
      try {
        const status = await tryDirectStatus(apiUrl, timeoutMs);
        return { status, transport: 'direct', apiUrl };
      } catch (directErr) {
        const combinedError =
          relayMsg.includes('PRIVATE_LAN_ISOLATED') ? relayErr : directErr;
        throw new ESP32ApiError(
          classifyConnectionError(combinedError, pageProtocol, apiUrl),
          apiUrl
        );
      }
    }
  }

  // HTTPS target or HTTP page: try direct first, fall back to relay on CORS/network block
  try {
    const status = await tryDirectStatus(apiUrl, timeoutMs);
    return { status, transport: 'direct', apiUrl };
  } catch (directErr) {
    const isLikelyCorsOrFetch =
      directErr instanceof TypeError ||
      (directErr instanceof Error &&
        directErr.message.toLowerCase().includes('failed to fetch'));

    if (isLikelyCorsOrFetch) {
      try {
        const result = await tryRelayStatus(validation.host, timeoutMs);
        return { status: result.status, transport: 'relay', apiUrl };
      } catch {
        // Report original direct error if relay also fails
      }
    }

    throw new ESP32ApiError(classifyConnectionError(directErr, pageProtocol, apiUrl), apiUrl);
  }
}

/**
 * Resets the ESP32 cumulative water usage counter via GET /api/reset.
 */
export async function resetTotalUsage(
  ipInput: string,
  mode: ConnectionMode = 'auto',
  timeoutMs: number = 5000
): Promise<void> {
  const validation = validateEsp32Host(ipInput);
  const resetUrl = buildResetUrl(validation.host || ipInput);

  if (!validation.valid) {
    const classified = classifyConnectionError(
      new Error(validation.error || 'Invalid IP address'),
      typeof window !== 'undefined' ? window.location.protocol : 'http:',
      resetUrl
    );
    throw new ESP32ApiError(classified, resetUrl);
  }

  const pageProtocol = typeof window !== 'undefined' ? window.location.protocol : 'http:';
  const preferRelayFirst = pageProtocol === 'https:' && validation.protocol === 'http:';

  const doDirect = async () => {
    const response = await fetchWithTimeout(resetUrl, timeoutMs);
    if (!response.ok) {
      throw new Error(`HTTP error status ${response.status} ${response.statusText}`.trim());
    }
  };

  const doRelay = async () => {
    const response = await fetchSameOriginRelay('/api/esp32/reset', validation.host, timeoutMs);
    if (!response.ok) {
      let body: Record<string, unknown> | null = null;
      try {
        body = (await response.json()) as Record<string, unknown>;
      } catch {
        body = null;
      }
      const code = typeof body?.code === 'string' ? body.code : '';
      const message =
        typeof body?.error === 'string'
          ? body.error
          : `HTTP error status ${response.status} ${response.statusText}`.trim();
      throw new Error(code ? `${code}: ${message}` : message);
    }
  };

  try {
    if (mode === 'direct') {
      await doDirect();
      return;
    }
    if (mode === 'relay') {
      await doRelay();
      return;
    }
    if (preferRelayFirst) {
      try {
        await doRelay();
        return;
      } catch {
        await doDirect();
        return;
      }
    }
    try {
      await doDirect();
    } catch {
      await doRelay();
    }
  } catch (err) {
    throw new ESP32ApiError(classifyConnectionError(err, pageProtocol, resetUrl), resetUrl);
  }
}

/**
 * Tests reachability of GET /api/status and measures round-trip latency.
 */
export async function testESP32Connection(
  ipInput: string,
  mode: ConnectionMode = 'auto'
): Promise<ESP32ConnectionTestResult> {
  const validation = validateEsp32Host(ipInput);
  const apiUrl = buildStatusUrl(validation.host || ipInput);
  const startedAt = performance.now();

  if (!validation.valid) {
    return {
      ok: false,
      apiUrl,
      latencyMs: 0,
      error: classifyConnectionError(
        new Error(validation.error || 'Invalid IP address'),
        typeof window !== 'undefined' ? window.location.protocol : 'http:',
        apiUrl
      ),
    };
  }

  try {
    const result = await getESP32Status(validation.host, mode, 6000);
    const latencyMs = Math.round(performance.now() - startedAt);
    return {
      ok: true,
      apiUrl: result.apiUrl,
      transport: result.transport,
      latencyMs,
      status: result.status,
    };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - startedAt);
    const classified =
      err instanceof ESP32ApiError
        ? err.classified
        : classifyConnectionError(
            err,
            typeof window !== 'undefined' ? window.location.protocol : 'http:',
            apiUrl
          );
    return {
      ok: false,
      apiUrl,
      latencyMs,
      error: classified,
    };
  }
}
