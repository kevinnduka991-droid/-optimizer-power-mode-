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
  chargedDuringSession: boolean;
  startLevel: number | null;
  autoStarted: boolean;
  recentAppCount: number;
  recentWindowMinutes: number;
  autoStartLevel: number;
  autoStartSuppressed: boolean;
  watcherRunning: boolean;
  /** True after Delete my data until a session starts or the watcher is restarted. */
  watcherPaused: boolean;
  /** Epoch ms of the watcher's last tick on the phone (0 = never). */
  watcherLastTick: number;
  /** Optional strict app blocking (off by default = safe mode). */
  strictModeEnabled: boolean;
  /** True only when strict mode is on and Android accessibility is bound. */
  strictBlockingActive: boolean;
  /** Temporary pause on strict-mode unused-app prompts. */
  blockerPaused: boolean;
  /** Epoch ms when the prompt pause ends (0 = none). */
  blockerPausedUntil: number;
  /** Android's own Battery Saver state; the app guides, never toggles it. */
  batterySaverOn: boolean;
  /** Crash reports stay on-device until this opt-in is switched on. */
  crashReportsOptIn: boolean;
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
  /** True when a verified device-bound licence token is stored. */
  entitlementValid: boolean;
  debugBypass: boolean;
  provider: string;
  providerConnected: boolean;
  priceLabel: string | null;
  message: string;
  /** False while checkout is deliberately switched off. */
  paymentsOpen: boolean;
  trialActive: boolean;
  trialExpired: boolean;
  trialDaysLeft: number;
  trialStartedAt: number;
  trialEndsAt: number;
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

export interface CrashRecord {
  id: string;
  at: number;
  kind: string;
  message: string;
  stack: string;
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
  chargedDuringSession: boolean;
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
  | 'privacy'
  | 'resilience'
  | 'summary'
  | 'sponsor'
  | 'unsupported';
