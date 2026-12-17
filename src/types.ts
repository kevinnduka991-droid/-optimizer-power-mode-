export type PowerLevel = 'full' | 'balanced' | 'saver' | 'critical';

export type PermissionKind =
  | 'accessibility'
  | 'writeSettings'
  | 'battery'
  | 'notifications';

export interface PolicyDecision {
  level: PowerLevel;
  /** 0-255, the value written to Settings.System.SCREEN_BRIGHTNESS. */
  brightness: number;
  /** Milliseconds written to Settings.System.SCREEN_OFF_TIMEOUT. */
  screenTimeoutMs: number;
  trimBackground: boolean;
  reason: string;
}

export interface OptimizerStatus {
  active: boolean;
  startedAt: number | null;
  targetMinutes: number;
  elapsedMinutes: number;
  remainingMinutes: number;
  batteryLevel: number;
  charging: boolean;
  startLevel: number | null;
  autoStarted: boolean;
  recentAppCount: number;
  recentWindowMinutes: number;
  autoStartLevel: number;
  autoStartSuppressed: boolean;
  watcherRunning: boolean;
  blockedCount: number;
  trimmedCount: number;
  policy: PolicyDecision;
  permissions: {
    accessibility: boolean;
    writeSettings: boolean;
    batteryOptimizationIgnored: boolean;
    notifications: boolean;
  };
}

export interface LicenseState {
  unlocked: boolean;
  debugBypass: boolean;
  provider: string;
  providerConnected: boolean;
  priceLabel: string | null;
  message: string;
}

export interface DiagnosticEntry {
  id: string;
  at: number;
  event: string;
  count: number;
}

export interface BatterySample {
  id: string;
  at: number;
  level: number;
  charging: boolean;
}

export interface DeviceInfo {
  brand: string;
  model: string;
  osVersion: string;
  apiLevel: number;
}

export interface SessionSummary {
  startedAt: number;
  endedAt: number;
  startLevel: number | null;
  endLevel: number;
  durationMinutes: number;
  targetMinutes: number;
  recentAppCount: number;
  blockedCount: number;
  autoStarted: boolean;
}

export type ScreenName =
  | 'boot'
  | 'paywall'
  | 'guide'
  | 'setup'
  | 'active'
  | 'diagnostics'
  | 'summary'
  | 'unsupported';
