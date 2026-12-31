export type AppTab = 'dashboard' | 'history' | 'notifications' | 'settings';

export type PollingIntervalMs = 1000 | 2000 | 5000;

export type ConnectionMode = 'auto' | 'direct' | 'relay';

export interface ESP32StatusResponse {
  waterFlowing: boolean;
  flowRate: number;
  totalLitres: number;
  sessionLitres: number;
  wifi: boolean;
}

export interface ActiveFlowSession {
  id: string;
  startTime: number;
  initialTotalLitres: number;
}

export interface FlowSessionRecord {
  id: string;
  startTime: number;
  endTime: number;
  durationMs: number;
  waterUsedLitres: number;
  averageFlowRate: number;
}

export type NotificationKind = 'flow_started' | 'flow_stopped';

export interface AppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  message: string;
  detail?: string;
  timestamp: number;
  read: boolean;
}

export interface ToastItem {
  id: string;
  kind: NotificationKind;
  title: string;
  message: string;
  detail?: string;
  timestamp: number;
}

export interface AppSettings {
  esp32Ip: string;
  pollingIntervalMs: PollingIntervalMs;
  connectionMode: ConnectionMode;
  notifyFlowStarted: boolean;
  notifyFlowStopped: boolean;
}

export type ConnectionState = 'unconfigured' | 'connecting' | 'connected' | 'disconnected';

export interface ConnectionDiagnostics {
  ip: string;
  apiUrl: string;
  status: ConnectionState;
  activeTransport: 'direct' | 'relay' | null;
  reconnectAttempts: number;
  lastSuccessfulUpdate: number | null;
  lastError: string | null;
  errorCategory: string | null;
  troubleshootingHint: string | null;
  isMixedContentRisk: boolean;
}
