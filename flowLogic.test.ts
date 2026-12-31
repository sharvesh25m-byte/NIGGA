import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildResetUrl,
  buildStatusUrl,
  classifyConnectionError,
  evaluateFlowTransition,
  formatDuration,
  formatFlowRate,
  formatLitres,
  isPrivateLanTarget,
  parseESP32StatusPayload,
  validateEsp32Host,
} from './flowLogic';

test('validateEsp32Host accepts valid IPv4 addresses and preserves https:// URLs', () => {
  assert.deepEqual(validateEsp32Host('10.171.152.139'), {
    valid: true,
    host: '10.171.152.139',
    protocol: 'http:',
    error: null,
  });

  assert.deepEqual(validateEsp32Host('http://192.168.1.45/api/status'), {
    valid: true,
    host: '192.168.1.45',
    protocol: 'http:',
    error: null,
  });

  assert.deepEqual(validateEsp32Host('https://esp32-water.trycloudflare.com/api/status'), {
    valid: true,
    host: 'https://esp32-water.trycloudflare.com',
    protocol: 'https:',
    error: null,
  });

  assert.equal(validateEsp32Host('esp32-water.local').valid, true);
  assert.equal(validateEsp32Host('localhost:8787').valid, true);
});

test('validateEsp32Host rejects invalid IP addresses and empty strings', () => {
  assert.equal(validateEsp32Host('').valid, false);
  assert.equal(validateEsp32Host('999.168.1.1').valid, false);
  assert.equal(validateEsp32Host('not an ip!').valid, false);
});

test('buildStatusUrl and buildResetUrl preserve HTTPS when entered and default to HTTP for local IPs', () => {
  assert.equal(buildStatusUrl('10.171.152.139'), 'http://10.171.152.139/api/status');
  assert.equal(buildResetUrl('10.171.152.139'), 'http://10.171.152.139/api/reset');
  assert.equal(
    buildStatusUrl('https://esp32-water.trycloudflare.com'),
    'https://esp32-water.trycloudflare.com/api/status'
  );
  assert.equal(
    buildResetUrl('https://esp32-water.trycloudflare.com'),
    'https://esp32-water.trycloudflare.com/api/reset'
  );
  assert.equal(buildStatusUrl(''), '');
});

test('isPrivateLanTarget identifies RFC1918 and .local targets vs public hosts', () => {
  assert.equal(isPrivateLanTarget('10.171.152.139'), true);
  assert.equal(isPrivateLanTarget('192.168.1.45'), true);
  assert.equal(isPrivateLanTarget('172.16.0.10'), true);
  assert.equal(isPrivateLanTarget('esp32-water.local'), true);
  assert.equal(isPrivateLanTarget('https://esp32-water.trycloudflare.com'), false);
  assert.equal(isPrivateLanTarget('203.0.113.10'), false);
});

test('parseESP32StatusPayload validates expected ESP32 JSON structure', () => {
  const parsed = parseESP32StatusPayload({
    waterFlowing: true,
    flowRate: 4.52,
    totalLitres: 12.347,
    sessionLitres: 2.185,
    wifi: true,
  });

  assert.deepEqual(parsed, {
    waterFlowing: true,
    flowRate: 4.52,
    totalLitres: 12.347,
    sessionLitres: 2.185,
    wifi: true,
  });

  assert.throws(() => parseESP32StatusPayload({ waterFlowing: 'yes' }), /waterFlowing/);
  assert.throws(() => parseESP32StatusPayload(null), /expected an object/);
});

test('classifyConnectionError detects mixed-content risk on HTTPS pages vs local Wi-Fi CORS', () => {
  const httpsErr = classifyConnectionError(
    new TypeError('Failed to fetch'),
    'https:',
    'http://10.171.152.139/api/status'
  );
  assert.equal(httpsErr.isMixedContentRisk, true);
  assert.match(httpsErr.category, /Mixed Content/i);

  const httpsTunnelErr = classifyConnectionError(
    new TypeError('Failed to fetch'),
    'https:',
    'https://esp32-water.trycloudflare.com/api/status'
  );
  assert.equal(httpsTunnelErr.isMixedContentRisk, false);

  const httpErr = classifyConnectionError(
    new TypeError('Failed to fetch'),
    'http:',
    'http://10.171.152.139/api/status'
  );
  assert.equal(httpErr.isMixedContentRisk, false);
  assert.match(httpErr.troubleshootingHint, /same Wi-Fi network/);
});

test('evaluateFlowTransition tracks false -> true -> false lifecycle without repeated notifications', () => {
  const t0 = 1_700_000_000_000;
  const t1 = t0 + 5 * 60_000 + 17_000;

  const idle = evaluateFlowTransition(
    false,
    { waterFlowing: false, flowRate: 0, totalLitres: 10.0, sessionLitres: 0, wifi: true },
    null,
    t0 - 1000
  );
  assert.equal(idle.notification, null);
  assert.equal(idle.nextActiveSession, null);

  const started = evaluateFlowTransition(
    false,
    { waterFlowing: true, flowRate: 4.52, totalLitres: 10.125, sessionLitres: 0.125, wifi: true },
    null,
    t0
  );
  assert.equal(started.notification?.kind, 'flow_started');
  assert.equal(started.notification?.title, 'Water Flow Started');
  assert.ok(started.nextActiveSession);
  assert.equal(started.completedSession, null);

  const steady = evaluateFlowTransition(
    true,
    { waterFlowing: true, flowRate: 4.6, totalLitres: 15.0, sessionLitres: 5.0, wifi: true },
    started.nextActiveSession,
    t0 + 60_000
  );
  assert.equal(steady.notification, null);
  assert.equal(steady.nextActiveSession?.id, started.nextActiveSession?.id);

  const stopped = evaluateFlowTransition(
    true,
    { waterFlowing: false, flowRate: 0, totalLitres: 33.42, sessionLitres: 23.42, wifi: true },
    steady.nextActiveSession,
    t1
  );
  assert.equal(stopped.notification?.kind, 'flow_stopped');
  assert.equal(stopped.notification?.title, 'Water Flow Stopped');
  assert.equal(stopped.notification?.detail, 'Water used during this session: 23.420 L');
  assert.equal(stopped.nextActiveSession, null);
  assert.ok(stopped.completedSession);
  assert.equal(stopped.completedSession?.waterUsedLitres, 23.42);
  assert.equal(stopped.completedSession?.durationMs, 317_000);
  assert.equal(stopped.completedSession?.averageFlowRate, 4.43);
});

test('formatting helpers maintain exact decimal precision and duration format', () => {
  assert.equal(formatFlowRate(4.5), '4.50');
  assert.equal(formatFlowRate(null), '—');
  assert.equal(formatLitres(12.347), '12.347');
  assert.equal(formatLitres(2), '2.000');
  assert.equal(formatLitres(null), '—');
  assert.equal(formatDuration(317_000), '5 min 17 sec');
  assert.equal(formatDuration(45_000), '45 sec');
});
