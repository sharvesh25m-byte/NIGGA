import type {
  AppNotification,
  AppSettings,
  ConnectionMode,
  FlowSessionRecord,
  PollingIntervalMs,
} from '../types/esp32';

const KEYS = {
  SETTINGS: 'swfm_settings_v1',
  FLOW_HISTORY: 'swfm_flow_history_v1',
  NOTIFICATIONS: 'swfm_notifications_v1',
} as const;

export const DEFAULT_SETTINGS: AppSettings = {
  esp32Ip: '',
  pollingIntervalMs: 1000,
  connectionMode: 'auto',
  notifyFlowStarted: true,
  notifyFlowStopped: true,
};

const VALID_INTERVALS: PollingIntervalMs[] = [1000, 2000, 5000];
const VALID_MODES: ConnectionMode[] = ['auto', 'direct', 'relay'];

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(KEYS.SETTINGS);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const pollingIntervalMs = VALID_INTERVALS.includes(parsed.pollingIntervalMs as PollingIntervalMs)
      ? (parsed.pollingIntervalMs as PollingIntervalMs)
      : DEFAULT_SETTINGS.pollingIntervalMs;
    const connectionMode = VALID_MODES.includes(parsed.connectionMode as ConnectionMode)
      ? (parsed.connectionMode as ConnectionMode)
      : DEFAULT_SETTINGS.connectionMode;

    return {
      esp32Ip: typeof parsed.esp32Ip === 'string' ? parsed.esp32Ip : '',
      pollingIntervalMs,
      connectionMode,
      notifyFlowStarted:
        typeof parsed.notifyFlowStarted === 'boolean'
          ? parsed.notifyFlowStarted
          : DEFAULT_SETTINGS.notifyFlowStarted,
      notifyFlowStopped:
        typeof parsed.notifyFlowStopped === 'boolean'
          ? parsed.notifyFlowStopped
          : DEFAULT_SETTINGS.notifyFlowStopped,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadFlowHistory(): FlowSessionRecord[] {
  try {
    const raw = localStorage.getItem(KEYS.FLOW_HISTORY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is FlowSessionRecord =>
        item &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.startTime === 'number' &&
        typeof item.endTime === 'number' &&
        typeof item.durationMs === 'number' &&
        typeof item.waterUsedLitres === 'number' &&
        typeof item.averageFlowRate === 'number'
    );
  } catch {
    return [];
  }
}

export function saveFlowHistory(history: FlowSessionRecord[]): void {
  try {
    localStorage.setItem(KEYS.FLOW_HISTORY, JSON.stringify(history));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

export function loadNotifications(): AppNotification[] {
  try {
    const raw = localStorage.getItem(KEYS.NOTIFICATIONS);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is AppNotification =>
        item &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.title === 'string' &&
        typeof item.message === 'string' &&
        typeof item.timestamp === 'number'
    );
  } catch {
    return [];
  }
}

export function saveNotifications(notifications: AppNotification[]): void {
  try {
    localStorage.setItem(KEYS.NOTIFICATIONS, JSON.stringify(notifications.slice(0, 100)));
  } catch {
    // Ignore storage quota errors cleanly
  }
}
