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
  allowedAppCount: number;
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

export interface NativeApp {
  packageName: string;
  label: string;
  /** data:image/png;base64,... or null when an icon cannot be read. */
  icon: string | null;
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

export interface SelectedApp extends NativeApp {
  selected: boolean;
}

export interface SessionSummary {
  startedAt: number;
  endedAt: number;
  startLevel: number | null;
  endLevel: number;
  durationMinutes: number;
  targetMinutes: number;
  allowedAppCount: number;
  blockedCount: number;
}

export type ScreenName =
  | 'boot'
  | 'guide'
  | 'setup'
  | 'picker'
  | 'active'
  | 'diagnostics'
  | 'summary'
  | 'unsupported';
