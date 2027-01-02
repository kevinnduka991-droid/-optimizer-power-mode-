import {NativeEventEmitter, NativeModules} from 'react-native';
import type {
  BatterySample,
  CrashRecord,
  DeviceInfo,
  DiagnosticEntry,
  LicenseState,
  OptimizerStatus,
} from '../types';

interface OptimizerNativeModule {
  addListener(eventName: string): void;
  removeListeners(count: number): void;
  getStatus(): Promise<OptimizerStatus>;
  startSession(targetMinutes: number): Promise<OptimizerStatus>;
  endSession(): Promise<OptimizerStatus>;
  getLicenseState(): Promise<LicenseState>;
  syncLicense(): Promise<LicenseState>;
  beginPurchase(): Promise<LicenseState>;
  restorePurchase(): Promise<LicenseState>;
  getDiagnostics(): Promise<DiagnosticEntry[]>;
  clearDiagnostics(): Promise<{ok: boolean}>;
  getBatterySamples(): Promise<BatterySample[]>;
  clearBatterySamples(): Promise<{ok: boolean}>;
  logEvent(event: string, count?: number): Promise<{ok: boolean}>;
  getDeviceInfo(): Promise<DeviceInfo>;
  prepareSessionAd(): void;
  showSessionAd(): void;
  openAccessibilitySettings(): Promise<{ok: boolean}>;
  openWriteSettings(): Promise<{ok: boolean}>;
  openBatteryOptimizationSettings(): Promise<{ok: boolean}>;
  openBatterySaverSettings(): Promise<{ok: boolean}>;
  openAppInfo(): Promise<{ok: boolean}>;
  openNotificationSettings(): Promise<{ok: boolean}>;
  requestNotificationPermission(): Promise<{ok: boolean}>;
  refreshNotificationsSetting(): Promise<{ok: boolean}>;
  restartWatcher(): Promise<OptimizerStatus>;
  setStrictMode(enabled: boolean): Promise<OptimizerStatus>;
  pauseBlocker(minutes: number): Promise<OptimizerStatus>;
  deleteMyData(): Promise<{ok: boolean}>;
  getCrashes(): Promise<CrashRecord[]>;
  clearCrashes(): Promise<{ok: boolean}>;
  setCrashReportsOptIn(enabled: boolean): Promise<{ok: boolean; enabled: boolean}>;
}

const native = NativeModules.Optimizer as
  | OptimizerNativeModule
  | undefined;

export const isNativeAvailable = native != null;

export const OptimizerEvents = native
  ? new NativeEventEmitter(native as never)
  : null;

function requireNative(): OptimizerNativeModule {
  if (!native) {
    throw new Error(
      'The native QuickRecharge module is missing. Rebuild the Android app (node setup.js, then npm run android).',
    );
  }
  return native;
}

function normaliseStatus(raw: Partial<OptimizerStatus>): OptimizerStatus {
  const level = raw.batteryLevel ?? 0;
  return {
    active: raw.active ?? false,
    startedAt: raw.startedAt ?? null,
    targetMinutes: raw.targetMinutes ?? 600,
    elapsedMinutes: raw.elapsedMinutes ?? 0,
    remainingMinutes: raw.remainingMinutes ?? 600,
    batteryLevel: Math.max(0, Math.min(100, Math.round(level))),
    charging: raw.charging ?? false,
    chargedDuringSession: Boolean(raw.chargedDuringSession),
    startLevel: raw.startLevel ?? null,
    autoStarted: raw.autoStarted ?? false,
    recentAppCount: Math.max(0, Math.round(raw.recentAppCount ?? 0)),
    recentWindowMinutes: Math.max(
      1,
      Math.round(raw.recentWindowMinutes ?? 30),
    ),
    autoStartLevel: Math.max(
      1,
      Math.min(100, Math.round(raw.autoStartLevel ?? 30)),
    ),
    autoStartSuppressed: raw.autoStartSuppressed ?? false,
    watcherRunning: raw.watcherRunning ?? false,
    watcherPaused: raw.watcherPaused ?? false,
    watcherLastTick: Math.max(0, Number(raw.watcherLastTick) || 0),
    strictModeEnabled: Boolean(raw.strictModeEnabled),
    strictBlockingActive: Boolean(raw.strictBlockingActive),
    blockerPaused: Boolean(raw.blockerPaused),
    blockerPausedUntil: Math.max(0, Number(raw.blockerPausedUntil) || 0),
    batterySaverOn: Boolean(raw.batterySaverOn),
    crashReportsOptIn: Boolean(raw.crashReportsOptIn),
    blockedCount: raw.blockedCount ?? 0,
    trimmedCount: raw.trimmedCount ?? 0,
    policy: raw.policy ?? {
      level: 'full',
      brightness: 255,
      screenTimeoutMs: 60000,
      trimBackground: false,
      reason: 'waiting for first reading',
    },
    permissions: {
      accessibility: raw.permissions?.accessibility ?? false,
      writeSettings: raw.permissions?.writeSettings ?? false,
      batteryOptimizationIgnored:
        raw.permissions?.batteryOptimizationIgnored ?? false,
      notifications: raw.permissions?.notifications ?? false,
    },
  };
}

function normaliseLicense(raw: Partial<LicenseState>): LicenseState {
  return {
    unlocked: Boolean(raw.unlocked),
    entitlementValid: Boolean(raw.entitlementValid),
    debugBypass: Boolean(raw.debugBypass),
    provider: String(raw.provider ?? 'not_connected'),
    providerConnected: Boolean(raw.providerConnected),
    priceLabel: raw.priceLabel ? String(raw.priceLabel) : null,
    message: String(raw.message ?? ''),
    paymentsOpen: Boolean(raw.paymentsOpen),
    trialActive: Boolean(raw.trialActive),
    trialExpired: Boolean(raw.trialExpired),
    trialDaysLeft: Math.max(0, Math.round(Number(raw.trialDaysLeft) || 0)),
    trialStartedAt: Math.max(0, Number(raw.trialStartedAt) || 0),
    trialEndsAt: Math.max(0, Number(raw.trialEndsAt) || 0),
  };
}

function normaliseSample(sample: BatterySample): BatterySample {
  return {
    id: String(sample.id),
    at: Number(sample.at) || Date.now(),
    level: Math.max(0, Math.min(100, Number(sample.level) || 0)),
    charging: Boolean(sample.charging),
  };
}

export const Optimizer = {
  async getStatus(): Promise<OptimizerStatus> {
    return normaliseStatus(await requireNative().getStatus());
  },

  async startSession(targetMinutes: number): Promise<OptimizerStatus> {
    return normaliseStatus(await requireNative().startSession(targetMinutes));
  },

  /** Load the fullscreen ad while the session summary is open. */
  prepareSessionAd(): void {
    native?.prepareSessionAd();
  },

  /** Show it, if it is ready, after the user closes the summary. */
  showSessionAd(): void {
    native?.showSessionAd();
  },

  async endSession(): Promise<OptimizerStatus> {
    return normaliseStatus(await requireNative().endSession());
  },

  async getLicenseState(): Promise<LicenseState> {
    return normaliseLicense(await requireNative().getLicenseState());
  },

  /** Re-check the purchase with Google Play and load the local price. */
  async syncLicense(): Promise<LicenseState> {
    return normaliseLicense(await requireNative().syncLicense());
  },

  async beginPurchase(): Promise<LicenseState> {
    return normaliseLicense(await requireNative().beginPurchase());
  },

  async restorePurchase(): Promise<LicenseState> {
    return normaliseLicense(await requireNative().restorePurchase());
  },

  async getDiagnostics(): Promise<DiagnosticEntry[]> {
    const entries = await requireNative().getDiagnostics();
    return entries.map(entry => ({
      id: String(entry.id),
      at: Number(entry.at) || Date.now(),
      event: String(entry.event).slice(0, 80),
      count: Math.max(0, Math.round(Number(entry.count) || 0)),
    }));
  },

  async clearDiagnostics(): Promise<void> {
    await requireNative().clearDiagnostics();
  },

  async getBatterySamples(): Promise<BatterySample[]> {
    return (await requireNative().getBatterySamples()).map(normaliseSample);
  },

  async clearBatterySamples(): Promise<void> {
    await requireNative().clearBatterySamples();
  },

  async logEvent(event: string, count = 1): Promise<void> {
    if (!native) {
      return;
    }
    await native.logEvent(event.slice(0, 80), Math.max(0, Math.round(count)));
  },

  async getDeviceInfo(): Promise<DeviceInfo> {
    return requireNative().getDeviceInfo();
  },

  async openAccessibilitySettings(): Promise<void> {
    await requireNative().openAccessibilitySettings();
  },

  async openWriteSettings(): Promise<void> {
    await requireNative().openWriteSettings();
  },

  async openBatteryOptimizationSettings(): Promise<void> {
    await requireNative().openBatteryOptimizationSettings();
  },

  async openBatterySaverSettings(): Promise<void> {
    await requireNative().openBatterySaverSettings();
  },

  async openAppInfo(): Promise<void> {
    await requireNative().openAppInfo();
  },

  async openNotificationSettings(): Promise<void> {
    await requireNative().openNotificationSettings();
  },

  async requestNotificationPermission(): Promise<void> {
    await requireNative().requestNotificationPermission();
  },

  async refreshNotificationsSetting(): Promise<void> {
    await requireNative().refreshNotificationsSetting();
  },

  async restartWatcher(): Promise<OptimizerStatus> {
    return normaliseStatus(await requireNative().restartWatcher());
  },

  async setStrictMode(enabled: boolean): Promise<OptimizerStatus> {
    return normaliseStatus(await requireNative().setStrictMode(Boolean(enabled)));
  },

  async pauseBlocker(minutes: number): Promise<OptimizerStatus> {
    return normaliseStatus(
      await requireNative().pauseBlocker(Math.max(0, Math.round(minutes))),
    );
  },

  async deleteMyData(): Promise<boolean> {
    const result = await requireNative().deleteMyData();
    return Boolean(result?.ok);
  },

  async getCrashes(): Promise<CrashRecord[]> {
    const raw = await requireNative().getCrashes();
    return (raw ?? []).map(crash => ({
      id: String(crash.id ?? ''),
      at: Number(crash.at) || Date.now(),
      kind: String(crash.kind ?? 'Crash').slice(0, 80),
      message: String(crash.message ?? '').slice(0, 300),
      stack: String(crash.stack ?? '').slice(0, 4000),
    }));
  },

  async clearCrashes(): Promise<void> {
    await requireNative().clearCrashes();
  },

  async setCrashReportsOptIn(enabled: boolean): Promise<boolean> {
    const result = await requireNative().setCrashReportsOptIn(Boolean(enabled));
    return Boolean(result?.enabled);
  },
};
