import {NativeEventEmitter, NativeModules} from 'react-native';
import type {
  BatterySample,
  DeviceInfo,
  DiagnosticEntry,
  NativeApp,
  OptimizerStatus,
} from '../types';

interface OptimizerNativeModule {
  addListener(eventName: string): void;
  removeListeners(count: number): void;
  getStatus(): Promise<OptimizerStatus>;
  listInstalledApps(): Promise<NativeApp[]>;
  setWhitelist(packages: string[]): Promise<{count: number}>;
  startSession(targetMinutes: number): Promise<OptimizerStatus>;
  endSession(): Promise<OptimizerStatus>;
  getDiagnostics(): Promise<DiagnosticEntry[]>;
  clearDiagnostics(): Promise<{ok: boolean}>;
  getBatterySamples(): Promise<BatterySample[]>;
  clearBatterySamples(): Promise<{ok: boolean}>;
  logEvent(event: string, count?: number): Promise<{ok: boolean}>;
  getDeviceInfo(): Promise<DeviceInfo>;
  openAccessibilitySettings(): Promise<{ok: boolean}>;
  openWriteSettings(): Promise<{ok: boolean}>;
  openBatteryOptimizationSettings(): Promise<{ok: boolean}>;
  openAppInfo(): Promise<{ok: boolean}>;
  openNotificationSettings(): Promise<{ok: boolean}>;
  requestNotificationPermission(): Promise<{ok: boolean}>;
  refreshNotificationsSetting(): Promise<{ok: boolean}>;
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
      'The native Optimizer module is missing. Rebuild the Android app (node setup.js, then npm run android).',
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
    startLevel: raw.startLevel ?? null,
    allowedAppCount: raw.allowedAppCount ?? 0,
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

function normaliseApp(app: NativeApp): NativeApp {
  return {
    packageName: String(app.packageName ?? ''),
    label: String(app.label ?? app.packageName ?? 'Unknown'),
    icon: app.icon ? String(app.icon) : null,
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

  async listInstalledApps(): Promise<NativeApp[]> {
    const apps = await requireNative().listInstalledApps();
    return [...apps]
      .map(normaliseApp)
      .filter(app => app.packageName.length > 0)
      .sort((a, b) => a.label.localeCompare(b.label));
  },

  async setWhitelist(packages: string[]): Promise<number> {
    const clean = Array.from(new Set(packages)).filter(Boolean).slice(0, 6);
    const result = await requireNative().setWhitelist(clean);
    return result.count;
  },

  async startSession(targetMinutes: number): Promise<OptimizerStatus> {
    return normaliseStatus(await requireNative().startSession(targetMinutes));
  },

  async endSession(): Promise<OptimizerStatus> {
    return normaliseStatus(await requireNative().endSession());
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
};
