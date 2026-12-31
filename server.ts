import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const ALLOW_LOCAL_LAN_PROXY = process.env.ALLOW_LOCAL_LAN_PROXY === 'true';

interface TargetValidation {
  ok: boolean;
  targetUrl?: URL;
  statusCode?: number;
  code?: string;
  error?: string;
}

function isPrivateOrBlockedIpv4(ip: string): {
  loopbackOrMetadata: boolean;
  privateLan: boolean;
} {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return { loopbackOrMetadata: false, privateLan: false };
  }
  const [a, b] = parts;

  // 127.0.0.0/8 loopback, 0.0.0.0/8 unspecified, 169.254.0.0/16 link-local / cloud metadata
  if (a === 127 || a === 0 || (a === 169 && b === 254)) {
    return { loopbackOrMetadata: true, privateLan: false };
  }

  // RFC1918 private LAN & CGNAT (10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 100.64.0.0/10)
  const isPrivateLan =
    a === 10 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 100 && b >= 64 && b <= 127);

  return { loopbackOrMetadata: false, privateLan: isPrivateLan };
}

function isPrivateOrBlockedIpv6(ip: string): {
  loopbackOrMetadata: boolean;
  privateLan: boolean;
} {
  const normalized = ip.toLowerCase();
  if (
    normalized === '::1' ||
    normalized === '::' ||
    normalized.startsWith('fe80:') ||
    normalized.startsWith('::ffff:127.') ||
    normalized.startsWith('::ffff:169.254.')
  ) {
    return { loopbackOrMetadata: true, privateLan: false };
  }
  if (normalized.startsWith('fc') || normalized.startsWith('fd')) {
    return { loopbackOrMetadata: false, privateLan: true };
  }
  return { loopbackOrMetadata: false, privateLan: false };
}

function validateRelayTarget(rawTarget: unknown): TargetValidation {
  if (typeof rawTarget !== 'string' || !rawTarget.trim()) {
    return {
      ok: false,
      statusCode: 400,
      code: 'MISSING_TARGET',
      error: 'Missing ESP32 target address.',
    };
  }

  const trimmed = rawTarget.trim();
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_TARGET',
      error: 'Invalid ESP32 IP address or URL.',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      statusCode: 400,
      code: 'UNSUPPORTED_PROTOCOL',
      error: 'Only HTTP and HTTPS ESP32 endpoints are supported.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      statusCode: 400,
      code: 'INVALID_TARGET',
      error: 'Credentials are not allowed in the ESP32 target URL.',
    };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname === 'metadata.google.internal' ||
    hostname === 'metadata'
  ) {
    return {
      ok: false,
      statusCode: 403,
      code: 'BLOCKED_HOST',
      error: 'Loopback and metadata addresses cannot be queried through the server relay.',
    };
  }

  const ipVersion = net.isIP(hostname);
  if (ipVersion === 4) {
    const check = isPrivateOrBlockedIpv4(hostname);
    if (check.loopbackOrMetadata) {
      return {
        ok: false,
        statusCode: 403,
        code: 'BLOCKED_HOST',
        error: 'Loopback and link-local metadata addresses are blocked.',
      };
    }
    if (check.privateLan && !ALLOW_LOCAL_LAN_PROXY) {
      return {
        ok: false,
        statusCode: 403,
        code: 'PRIVATE_LAN_ISOLATED',
        error: `Cloud server cannot reach private Wi-Fi IP ${hostname}. Use an HTTPS tunnel URL (e.g. Cloudflare Tunnel / ngrok) for your ESP32, or run this app locally on the same Wi-Fi with ALLOW_LOCAL_LAN_PROXY=true.`,
      };
    }
  } else if (ipVersion === 6) {
    const check = isPrivateOrBlockedIpv6(hostname);
    if (check.loopbackOrMetadata) {
      return {
        ok: false,
        statusCode: 403,
        code: 'BLOCKED_HOST',
        error: 'Loopback and link-local IPv6 addresses are blocked.',
      };
    }
    if (check.privateLan && !ALLOW_LOCAL_LAN_PROXY) {
      return {
        ok: false,
        statusCode: 403,
        code: 'PRIVATE_LAN_ISOLATED',
        error: `Cloud server cannot reach private IPv6 address ${hostname}.`,
      };
    }
  } else if (hostname.endsWith('.local') && !ALLOW_LOCAL_LAN_PROXY) {
    return {
      ok: false,
      statusCode: 403,
      code: 'PRIVATE_LAN_ISOLATED',
      error: `Cloud server cannot resolve local mDNS hostname ${hostname}. Use an HTTPS tunnel URL or run the server locally on your Wi-Fi.`,
    };
  }

  return { ok: true, targetUrl: parsed };
}

function isValidESP32Payload(data: unknown): boolean {
  if (!data || typeof data !== 'object') return false;
  const record = data as Record<string, unknown>;
  return (
    typeof record.waterFlowing === 'boolean' &&
    typeof record.flowRate === 'number' &&
    Number.isFinite(record.flowRate) &&
    typeof record.totalLitres === 'number' &&
    Number.isFinite(record.totalLitres) &&
    typeof record.sessionLitres === 'number' &&
    Number.isFinite(record.sessionLitres) &&
    typeof record.wifi === 'boolean'
  );
}

async function fetchESP32Endpoint(
  targetUrl: URL,
  apiPath: '/api/status' | '/api/reset',
  timeoutMs: number
): Promise<{ status: number; body: unknown }> {
  const upstreamUrl = `${targetUrl.protocol}//${targetUrl.host}${apiPath}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(upstreamUrl, {
      method: 'GET',
      redirect: 'error',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    const text = await response.text();
    let json: unknown = null;
    if (text.trim()) {
      try {
        json = JSON.parse(text);
      } catch {
        json = { raw: text };
      }
    }

    return { status: response.status, body: json };
  } finally {
    clearTimeout(timer);
  }
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      localLanProxyEnabled: ALLOW_LOCAL_LAN_PROXY,
    });
  });

  app.get('/api/esp32/status', async (req, res) => {
    const validation = validateRelayTarget(req.query.target);
    if (!validation.ok || !validation.targetUrl) {
      res.status(validation.statusCode ?? 400).json({
        code: validation.code ?? 'INVALID_TARGET',
        error: validation.error ?? 'Invalid ESP32 target.',
      });
      return;
    }

    try {
      const upstream = await fetchESP32Endpoint(validation.targetUrl, '/api/status', 5500);
      if (upstream.status < 200 || upstream.status >= 300) {
        res.status(502).json({
          code: 'ESP32_HTTP_ERROR',
          error: `ESP32 responded with HTTP ${upstream.status}.`,
        });
        return;
      }

      if (!isValidESP32Payload(upstream.body)) {
        res.status(502).json({
          code: 'INVALID_ESP32_PAYLOAD',
          error: 'ESP32 returned unexpected JSON format at /api/status.',
        });
        return;
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json(upstream.body);
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      const message = err instanceof Error ? err.message : 'Failed to reach ESP32';
      res.status(isTimeout ? 504 : 502).json({
        code: isTimeout ? 'ESP32_TIMEOUT' : 'ESP32_UNREACHABLE',
        error: isTimeout ? 'ESP32 request timed out.' : message,
      });
    }
  });

  app.get('/api/esp32/reset', async (req, res) => {
    const validation = validateRelayTarget(req.query.target);
    if (!validation.ok || !validation.targetUrl) {
      res.status(validation.statusCode ?? 400).json({
        code: validation.code ?? 'INVALID_TARGET',
        error: validation.error ?? 'Invalid ESP32 target.',
      });
      return;
    }

    try {
      const upstream = await fetchESP32Endpoint(validation.targetUrl, '/api/reset', 5000);
      if (upstream.status < 200 || upstream.status >= 300) {
        res.status(502).json({
          code: 'ESP32_HTTP_ERROR',
          error: `ESP32 reset returned HTTP ${upstream.status}.`,
        });
        return;
      }

      res.setHeader('Cache-Control', 'no-store');
      res.json(upstream.body ?? { reset: true });
    } catch (err) {
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      const message = err instanceof Error ? err.message : 'Failed to reach ESP32';
      res.status(isTimeout ? 504 : 502).json({
        code: isTimeout ? 'ESP32_TIMEOUT' : 'ESP32_UNREACHABLE',
        error: isTimeout ? 'ESP32 reset timed out.' : message,
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Smart Water Flow Monitor server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
