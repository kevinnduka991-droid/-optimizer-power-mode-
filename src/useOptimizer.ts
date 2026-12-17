import AsyncStorage from '@react-native-async-storage/async-storage';
import {useCallback, useEffect, useRef, useState} from 'react';
import {AppState, Share} from 'react-native';
import {
  SAMPLE_SYNC_MS,
  STATUS_POLL_MS,
  TARGET_MINUTES,
  isCloudConfigured,
} from './config';
import {Optimizer, OptimizerEvents, isNativeAvailable} from './native/Optimizer';
import {sync, type SyncState} from './sync/SyncClient';
import type {
  BatterySample,
  DeviceInfo,
  DiagnosticEntry,
  LicenseState,
  OptimizerStatus,
  PermissionKind,
  ScreenName,
  SessionSummary,
} from './types';

const GUIDE_DISMISSED_KEY = 'optimizer.guide.dismissed.v1';
const STATUS_EVENT = 'optimizerStatus';
const BLOCKED_EVENT = 'optimizerBlocked';

function friendly(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return 'Something went wrong. Open Diagnostics for details.';
}

function allPermissionsOn(status: OptimizerStatus | null): boolean {
  const permissions = status?.permissions;
  return Boolean(
    permissions?.accessibility &&
      permissions?.writeSettings &&
      permissions?.batteryOptimizationIgnored &&
      permissions?.notifications,
  );
}

export interface OptimizerApi {
  screen: ScreenName;
  status: OptimizerStatus | null;
  license: LicenseState | null;
  samples: BatterySample[];
  diagnostics: DiagnosticEntry[];
  syncState: SyncState | null;
  device: DeviceInfo | null;
  summary: SessionSummary | null;
  error: string | null;
  notice: string | null;
  starting: boolean;
  ending: boolean;
  licenseBusy: boolean;
  setScreen: (screen: ScreenName) => void;
  refresh: () => Promise<void>;
  requestPermission: (kind: PermissionKind) => Promise<void>;
  openAppInfo: () => Promise<void>;
  openNotificationSettings: () => Promise<void>;
  dismissGuide: () => Promise<void>;
  start: () => Promise<void>;
  end: () => Promise<void>;
  openDiagnostics: () => void;
  closeDiagnostics: () => void;
  sendLog: () => Promise<void>;
  clearLog: () => Promise<void>;
  retrySync: () => Promise<void>;
  finishSummary: () => void;
  dismissNotice: () => void;
  openPaywall: () => void;
  closePaywall: () => void;
  beginPurchase: () => Promise<void>;
  restorePurchase: () => Promise<void>;
}

export function useOptimizer(): OptimizerApi {
  const [screen, setScreenState] = useState<ScreenName>('boot');
  const [status, setStatus] = useState<OptimizerStatus | null>(null);
  const [license, setLicense] = useState<LicenseState | null>(null);
  const [samples, setSamples] = useState<BatterySample[]>([]);
  const [diagnostics, setDiagnostics] = useState<DiagnosticEntry[]>([]);
  const [syncState, setSyncState] = useState<SyncState | null>(null);
  const [device, setDevice] = useState<DeviceInfo | null>(null);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [ending, setEnding] = useState(false);
  const [licenseBusy, setLicenseBusy] = useState(false);

  const screenRef = useRef<ScreenName>('boot');
  const diagOriginRef = useRef<ScreenName>('setup');
  const licenseRef = useRef<LicenseState | null>(null);
  const guideDismissedRef = useRef(false);
  const lastSampleAtRef = useRef(0);
  const syncedStartRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const setScreen = useCallback((next: ScreenName) => {
    screenRef.current = next;
    setScreenState(next);
  }, []);

  const applyLicense = useCallback((next: LicenseState) => {
    licenseRef.current = next;
    setLicense(next);
  }, []);

  // Native PowerService can auto-start at 30% without JS running. Whenever
  // status shows an active session that has not been queued for sync yet,
  // record it (SyncClient reuses a matching pending row on repeat calls).
  const trackSession = useCallback((next: OptimizerStatus) => {
    if (!next.active || next.startedAt == null) {
      if (!next.active) {
        syncedStartRef.current = null;
      }
      return;
    }
    if (syncedStartRef.current === next.startedAt) {
      return;
    }
    syncedStartRef.current = next.startedAt;
    void sync.startSession({
      startedAt: next.startedAt,
      startLevel: next.startLevel ?? next.batteryLevel,
      targetMinutes: next.targetMinutes,
      allowedAppCount: next.recentAppCount,
    });
  }, []);

  const refreshDiagnostics = useCallback(async () => {
    if (!isNativeAvailable) {
      return;
    }
    try {
      const entries = await Optimizer.getDiagnostics();
      if (mountedRef.current) {
        setDiagnostics(entries.slice(-200));
      }
    } catch {
      // The log screen shows the last good snapshot.
    }
  }, []);

  const refreshSyncState = useCallback(async () => {
    try {
      const state = await sync.state();
      if (mountedRef.current) {
        setSyncState(state);
      }
    } catch {
      // Non-fatal.
    }
  }, []);

  const refresh = useCallback(async () => {
    if (!isNativeAvailable) {
      return;
    }
    try {
      const next = await Optimizer.getStatus();
      if (!mountedRef.current) {
        return;
      }
      setStatus(next);
      trackSession(next);
      if (next.active) {
        const fresh = await Optimizer.getBatterySamples();
        if (mountedRef.current) {
          setSamples(fresh);
        }
        const newSamples = fresh.filter(
          sample => sample.at > lastSampleAtRef.current,
        );
        if (newSamples.length > 0) {
          lastSampleAtRef.current = Math.max(
            ...newSamples.map(sample => sample.at),
          );
          const sessionId = sync.currentSessionId();
          if (sessionId) {
            void sync.sendBatterySamples(sessionId, newSamples);
          }
        }
        if (
          screenRef.current === 'setup' ||
          screenRef.current === 'boot' ||
          screenRef.current === 'guide'
        ) {
          setScreen('active');
        }
      } else if (screenRef.current === 'setup') {
        const needsGuide =
          !allPermissionsOn(next) &&
          (!next.permissions.accessibility || !guideDismissedRef.current);
        if (needsGuide) {
          setScreen('guide');
        }
      }
      setError(null);
    } catch (err) {
      if (mountedRef.current) {
        setError(friendly(err));
      }
    }
    void refreshSyncState();
  }, [refreshSyncState, setScreen, trackSession]);

  const bootstrap = useCallback(async () => {
    if (!isNativeAvailable) {
      setScreen('unsupported');
      return;
    }
    try {
      const [nextStatus, nextLicense, guideDismissedRaw] = await Promise.all([
        Optimizer.getStatus(),
        Optimizer.getLicenseState(),
        AsyncStorage.getItem(GUIDE_DISMISSED_KEY),
      ]);
      if (!mountedRef.current) {
        return;
      }
      applyLicense(nextLicense);
      setStatus(nextStatus);
      trackSession(nextStatus);
      guideDismissedRef.current = guideDismissedRaw === '1';

      if (!nextLicense.unlocked) {
        setScreen('paywall');
        return;
      }

      if (nextStatus.active) {
        lastSampleAtRef.current = 0;
        const fresh = await Optimizer.getBatterySamples();
        if (mountedRef.current) {
          setSamples(fresh);
        }
      }

      const needsGuide =
        !nextStatus.active &&
        !allPermissionsOn(nextStatus) &&
        (!nextStatus.permissions.accessibility || !guideDismissedRef.current);
      setScreen(
        nextStatus.active ? 'active' : needsGuide ? 'guide' : 'setup',
      );

      const [entries, state, info] = await Promise.all([
        Optimizer.getDiagnostics(),
        sync.state(),
        Optimizer.getDeviceInfo(),
      ]);
      if (mountedRef.current) {
        setDiagnostics(entries.slice(-200));
        setSyncState(state);
        setDevice(info);
      }
      void sync.init();
    } catch (err) {
      if (mountedRef.current) {
        setError(friendly(err));
        setScreen('setup');
      }
    }
  }, [applyLicense, setScreen, trackSession]);

  useEffect(() => {
    mountedRef.current = true;
    void bootstrap();
    return () => {
      mountedRef.current = false;
    };
  }, [bootstrap]);

  // Poll status while the JS thread is alive. Kotlin keeps Power Mode running
  // when the screen is off; this only refreshes what is displayed.
  useEffect(() => {
    if (!isNativeAvailable) {
      return undefined;
    }
    const interval = setInterval(() => {
      void refresh();
    }, STATUS_POLL_MS);
    const appState = AppState.addEventListener('change', next => {
      if (next === 'active') {
        void refresh();
        void refreshDiagnostics();
        void sync.flush();
      }
    });
    return () => {
      clearInterval(interval);
      appState.remove();
    };
  }, [refresh, refreshDiagnostics]);

  // While the guided setup is visible, poll faster so permissions update as
  // soon as the user returns from an Android settings screen.
  useEffect(() => {
    if (screen !== 'guide' || !isNativeAvailable) {
      return undefined;
    }
    const interval = setInterval(() => {
      void refresh();
    }, 1_200);
    return () => clearInterval(interval);
  }, [refresh, screen]);

  // Periodic diagnostics + sample upload while a session is running.
  useEffect(() => {
    if (!status?.active) {
      return undefined;
    }
    const interval = setInterval(() => {
      void sync.sendDiagnostics(sync.currentSessionId() ?? undefined);
    }, SAMPLE_SYNC_MS);
    return () => clearInterval(interval);
  }, [status?.active]);

  useEffect(() => {
    if (!OptimizerEvents) {
      return undefined;
    }
    const statusSub = OptimizerEvents.addListener(STATUS_EVENT, () => {
      void refresh();
    });
    const blockedSub = OptimizerEvents.addListener(BLOCKED_EVENT, () => {
      void refresh();
    });
    return () => {
      statusSub.remove();
      blockedSub.remove();
    };
  }, [refresh]);

  useEffect(() => {
    if (!notice) {
      return undefined;
    }
    const timer = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  const requestPermission = useCallback<OptimizerApi['requestPermission']>(
    async kind => {
      try {
        if (kind === 'accessibility') {
          await Optimizer.openAccessibilitySettings();
        } else if (kind === 'writeSettings') {
          await Optimizer.openWriteSettings();
        } else if (kind === 'battery') {
          await Optimizer.openBatteryOptimizationSettings();
        } else {
          await Optimizer.requestNotificationPermission();
          await Optimizer.refreshNotificationsSetting();
          await refresh();
          // Fallback if the Android permission callback is delayed.
          setTimeout(() => {
            void refresh();
          }, 700);
        }
      } catch (err) {
        setError(friendly(err));
      }
    },
    [refresh],
  );

  const openAppInfo = useCallback(async () => {
    try {
      await Optimizer.openAppInfo();
    } catch (err) {
      setError(friendly(err));
    }
  }, []);

  const openNotificationSettings = useCallback(async () => {
    try {
      await Optimizer.openNotificationSettings();
    } catch (err) {
      setError(friendly(err));
    }
  }, []);

  const dismissGuide = useCallback(async () => {
    guideDismissedRef.current = true;
    try {
      await AsyncStorage.setItem(GUIDE_DISMISSED_KEY, '1');
    } catch {
      // The session still works without the preference.
    }
    setScreen('setup');
  }, [setScreen]);

  const start = useCallback(async () => {
    if (starting) {
      return;
    }
    setStarting(true);
    try {
      const current = await Optimizer.getStatus();
      if (!licenseRef.current?.unlocked) {
        setNotice('Unlock Optimizer before starting Power Mode.');
        setScreen('paywall');
        return;
      }
      if (!current.permissions.accessibility) {
        setNotice('Turn on the Optimizer blocker in guided setup before starting.');
        setScreen('guide');
        return;
      }
      if (current.active) {
        setStatus(current);
        setScreen('active');
        return;
      }
      const next = await Optimizer.startSession(TARGET_MINUTES);
      if (!mountedRef.current) {
        return;
      }
      lastSampleAtRef.current = 0;
      setSamples([]);
      setStatus(next);
      setScreen('active');
      setError(null);
      trackSession(next);
      void refreshDiagnostics();
    } catch (err) {
      setError(friendly(err));
    } finally {
      if (mountedRef.current) {
        setStarting(false);
      }
    }
  }, [refreshDiagnostics, setScreen, starting, trackSession]);

  const end = useCallback(async () => {
    if (ending) {
      return;
    }
    setEnding(true);
    try {
      // Read the latest native state first so auto-started sessions and
      // counters are accurate even if the last UI poll is a few seconds old.
      const before = await Optimizer.getStatus().catch(() => status);
      if (before?.active && before.startedAt != null) {
        syncedStartRef.current = before.startedAt;
        await sync.startSession({
          startedAt: before.startedAt,
          startLevel: before.startLevel ?? before.batteryLevel,
          targetMinutes: before.targetMinutes,
          allowedAppCount: before.recentAppCount,
        });
      }
      const next = await Optimizer.endSession();
      if (!mountedRef.current) {
        return;
      }
      syncedStartRef.current = null;
      const endedAt = Date.now();
      const freshSamples = await Optimizer.getBatterySamples();
      setSamples(freshSamples);
      setStatus(next);
      const startedAt = before?.startedAt ?? endedAt;
      const result: SessionSummary = {
        startedAt,
        endedAt,
        startLevel: before?.startLevel ?? null,
        endLevel: next.batteryLevel,
        durationMinutes: Math.max(
          1,
          Math.round((endedAt - startedAt) / 60_000),
        ),
        targetMinutes: before?.targetMinutes ?? TARGET_MINUTES,
        recentAppCount: before?.recentAppCount ?? 0,
        blockedCount: before?.blockedCount ?? 0,
        autoStarted: before?.autoStarted ?? false,
      };
      setSummary(result);
      setScreen('summary');
      void sync.endSession(
        {endedAt, endLevel: next.batteryLevel},
        freshSamples,
      );
      void refreshDiagnostics();
    } catch (err) {
      setError(friendly(err));
    } finally {
      if (mountedRef.current) {
        setEnding(false);
      }
    }
  }, [ending, refreshDiagnostics, setScreen, status]);

  const openDiagnostics = useCallback(() => {
    diagOriginRef.current = screenRef.current;
    setScreen('diagnostics');
    void refreshDiagnostics();
    void refreshSyncState();
  }, [refreshDiagnostics, refreshSyncState, setScreen]);

  const closeDiagnostics = useCallback(() => {
    const origin = diagOriginRef.current;
    if (origin === 'active' && status?.active) {
      setScreen('active');
    } else if (origin === 'summary') {
      setScreen('summary');
    } else if (origin === 'guide') {
      setScreen('guide');
    } else if (origin === 'paywall' && !licenseRef.current?.unlocked) {
      setScreen('paywall');
    } else {
      setScreen('setup');
    }
  }, [setScreen, status?.active]);

  const sendLog = useCallback(async () => {
    try {
      const entries = await Optimizer.getDiagnostics();
      setDiagnostics(entries.slice(-200));
      if (!isCloudConfigured()) {
        await Share.share({
          title: 'Optimizer diagnostics',
          message: JSON.stringify(entries.slice(-80), null, 2),
        });
        setNotice('Cloud sync is off, so the log was opened for sharing.');
        return;
      }
      await sync.sendDiagnostics(sync.currentSessionId() ?? undefined);
      await sync.flush();
      await refreshSyncState();
      setNotice('Log queued. It retries automatically until it arrives.');
    } catch (err) {
      setError(friendly(err));
    }
  }, [refreshSyncState]);

  const clearLog = useCallback(async () => {
    try {
      await Optimizer.clearDiagnostics();
      setDiagnostics([]);
    } catch (err) {
      setError(friendly(err));
    }
  }, []);

  const retrySync = useCallback(async () => {
    await sync.flush();
    await refreshSyncState();
  }, [refreshSyncState]);

  const finishSummary = useCallback(() => {
    setSummary(null);
    setScreen(status?.permissions.accessibility ? 'setup' : 'guide');
  }, [setScreen, status?.permissions.accessibility]);

  const dismissNotice = useCallback(() => setNotice(null), []);

  const openPaywall = useCallback(() => {
    setScreen('paywall');
  }, [setScreen]);

  const closePaywall = useCallback(() => {
    if (!licenseRef.current?.unlocked) {
      return;
    }
    setScreen(status?.permissions.accessibility ? 'setup' : 'guide');
  }, [setScreen, status?.permissions.accessibility]);

  const runLicenseAction = useCallback(
    async (action: 'purchase' | 'restore') => {
      if (licenseBusy) {
        return;
      }
      setLicenseBusy(true);
      try {
        const next =
          action === 'purchase'
            ? await Optimizer.beginPurchase()
            : await Optimizer.restorePurchase();
        if (!mountedRef.current) {
          return;
        }
        applyLicense(next);
        if (next.unlocked) {
          if (next.debugBypass) {
            setNotice(
              next.message ||
                'Developer build: the licence gate is bypassed for testing.',
            );
          } else {
            setNotice('Licence active on this device.');
          }
          await bootstrap();
        } else {
          setNotice(next.message || 'No licence is active on this device yet.');
        }
      } catch (err) {
        setError(friendly(err));
      } finally {
        if (mountedRef.current) {
          setLicenseBusy(false);
        }
      }
    },
    [applyLicense, bootstrap, licenseBusy],
  );

  const beginPurchase = useCallback(
    () => runLicenseAction('purchase'),
    [runLicenseAction],
  );
  const restorePurchase = useCallback(
    () => runLicenseAction('restore'),
    [runLicenseAction],
  );

  return {
    screen,
    status,
    license,
    samples,
    diagnostics,
    syncState,
    device,
    summary,
    error,
    notice,
    starting,
    ending,
    licenseBusy,
    setScreen,
    refresh,
    requestPermission,
    openAppInfo,
    openNotificationSettings,
    dismissGuide,
    start,
    end,
    openDiagnostics,
    closeDiagnostics,
    sendLog,
    clearLog,
    retrySync,
    finishSummary,
    dismissNotice,
    openPaywall,
    closePaywall,
    beginPurchase,
    restorePurchase,
  };
}
