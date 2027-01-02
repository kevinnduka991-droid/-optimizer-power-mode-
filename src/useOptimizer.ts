import {loadSponsor, type SponsorAd} from './sponsor';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useCallback, useEffect, useRef, useState} from 'react';
import {AppState, Share} from 'react-native';
import {
  BLOCKER_PAUSE_MINUTES,
  SAMPLE_SYNC_MS,
  STATUS_POLL_MS,
  TARGET_MINUTES,
  isCloudConfigured,
} from './config';
import {Optimizer, OptimizerEvents, isNativeAvailable} from './native/Optimizer';
import {sync, type SyncState} from './sync/SyncClient';
import type {
  BatterySample,
  CrashRecord,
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

/**
 * Safe mode needs three core permissions. Accessibility is optional and
 * only powers strict app blocking, so it never blocks setup or starting.
 */
function corePermissionsOn(status: OptimizerStatus | null): boolean {
  const permissions = status?.permissions;
  return Boolean(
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
  crashes: CrashRecord[];
  syncState: SyncState | null;
  device: DeviceInfo | null;
  summary: SessionSummary | null;
  error: string | null;
  notice: string | null;
  starting: boolean;
  ending: boolean;
  licenseBusy: boolean;
  deleting: boolean;
  restartingWatcher: boolean;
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
  openPrivacy: () => void;
  closePrivacy: () => void;
  openResilience: () => void;
  closeResilience: () => void;
  restartWatcher: () => Promise<void>;
  setStrictMode: (enabled: boolean) => Promise<void>;
  pauseBlocker: (minutes: number) => Promise<void>;
  openBatterySaver: () => Promise<void>;
  deleteMyData: () => Promise<void>;
  refreshCrashes: () => Promise<void>;
  clearCrashes: () => Promise<void>;
  setCrashReportsOptIn: (enabled: boolean) => Promise<void>;
  sendLog: () => Promise<void>;
  clearLog: () => Promise<void>;
  retrySync: () => Promise<void>;
  sponsor: SponsorAd | null;
  finishSummary: () => void;
  closeSponsor: () => void;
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
  const [crashes, setCrashes] = useState<CrashRecord[]>([]);
  const [syncState, setSyncState] = useState<SyncState | null>(null);
  const [device, setDevice] = useState<DeviceInfo | null>(null);
  const [summary, setSummary] = useState<SessionSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [ending, setEnding] = useState(false);
  const [licenseBusy, setLicenseBusy] = useState(false);
  const [sponsor, setSponsor] = useState<SponsorAd | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [restartingWatcher, setRestartingWatcher] = useState(false);

  const screenRef = useRef<ScreenName>('boot');
  const diagOriginRef = useRef<ScreenName>('setup');
  const overlayOriginRef = useRef<ScreenName>('setup');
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

  const refreshCrashes = useCallback(async () => {
    if (!isNativeAvailable) {
      return;
    }
    try {
      const list = await Optimizer.getCrashes();
      if (mountedRef.current) {
        setCrashes(list.slice(-5));
      }
    } catch {
      // Keep the last good snapshot.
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
      // If the 30-day free trial runs out while the app is open, refresh the
      // licence state once and switch straight to the locked paywall.
      const currentLicense = licenseRef.current;
      if (
        currentLicense &&
        !currentLicense.unlocked &&
        screenRef.current !== 'paywall'
      ) {
        setScreen('paywall');
      } else if (
        currentLicense &&
        currentLicense.trialActive &&
        !currentLicense.debugBypass &&
        !currentLicense.entitlementValid &&
        Date.now() >= currentLicense.trialEndsAt
      ) {
        const nextLicense = await Optimizer.getLicenseState();
        if (!mountedRef.current) {
          return;
        }
        applyLicense(nextLicense);
        if (!nextLicense.unlocked) {
          setScreen('paywall');
        }
      }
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
          !corePermissionsOn(next) && !guideDismissedRef.current;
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
  }, [applyLicense, refreshSyncState, setScreen, trackSession]);

  const bootstrap = useCallback(async (withSync = true) => {
    if (!isNativeAvailable) {
      setScreen('unsupported');
      return;
    }
    try {
      const [nextStatus, nextLicense, guideDismissedRaw, crashList] =
        await Promise.all([
          Optimizer.getStatus(),
          Optimizer.getLicenseState(),
          AsyncStorage.getItem(GUIDE_DISMISSED_KEY),
          Optimizer.getCrashes().catch(() => [] as CrashRecord[]),
        ]);
      if (!mountedRef.current) {
        return;
      }
      applyLicense(nextLicense);
      setStatus(nextStatus);
      setCrashes(crashList.slice(-5));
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
        !corePermissionsOn(nextStatus) &&
        !guideDismissedRef.current;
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
      if (withSync) {
        void sync.init();
      }
    } catch (err) {
      if (mountedRef.current) {
        setError(friendly(err));
        setScreen('setup');
      }
    }
  }, [applyLicense, setScreen, trackSession]);

  // Purchases made on another phone, refunds and payments that were pending
  // all reach the app here.
  const syncLicense = useCallback(async () => {
    if (!isNativeAvailable) {
      return;
    }
    try {
      const wasLocked = licenseRef.current?.unlocked === false;
      const next = await Optimizer.syncLicense();
      if (!mountedRef.current) {
        return;
      }
      applyLicense(next);
      if (wasLocked && next.unlocked) {
        await bootstrap();
      }
    } catch {
      // Offline or no Play Store: keep the stored licence state.
    }
  }, [applyLicense, bootstrap]);

  useEffect(() => {
    mountedRef.current = true;
    void bootstrap().then(syncLicense);
    return () => {
      mountedRef.current = false;
    };
  }, [bootstrap, syncLicense]);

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
        void syncLicense();
        void refreshDiagnostics();
        void sync.flush();
      }
    });
    return () => {
      clearInterval(interval);
      appState.remove();
    };
  }, [refresh, refreshDiagnostics, syncLicense]);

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
      const [current, freshLicense] = await Promise.all([
        Optimizer.getStatus(),
        Optimizer.getLicenseState(),
      ]);
      if (mountedRef.current) {
        applyLicense(freshLicense);
      }
      if (!freshLicense.unlocked) {
        setNotice(
          freshLicense.trialExpired
            ? 'Your 30-day free trial has ended. Buy once to keep using Power Mode.'
            : 'Unlock QuickRecharge before starting Power Mode.',
        );
        setScreen('paywall');
        return;
      }
      // Safe mode starts without accessibility; strict blocking is optional.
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
  }, [applyLicense, refreshDiagnostics, setScreen, starting, trackSession]);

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
        // Native elapsed time counts only on-battery minutes. Do not use
        // wall clock here: charging pauses Power Mode and must not be
        // reported as runtime achieved.
        durationMinutes: Math.max(0, Math.round(before?.elapsedMinutes ?? 0)),
        chargedDuringSession: Boolean(before?.chargedDuringSession),
        targetMinutes: before?.targetMinutes ?? TARGET_MINUTES,
        recentAppCount: before?.recentAppCount ?? 0,
        blockedCount: before?.blockedCount ?? 0,
        autoStarted: before?.autoStarted ?? false,
      };
      setSummary(result);
      setScreen('summary');
      // The owner's own advertisers come first; AdMob fills an empty slot.
      setSponsor(null);
      // Nobody sees ads after buying, or while the app is locked.
      const license = licenseRef.current;
      const adsOn = license?.unlocked && !license.entitlementValid;
      void (adsOn ? loadSponsor() : Promise.resolve(null)).then(ad => {
        if (screenRef.current !== 'summary') {
          return;
        }
        if (ad) {
          setSponsor(ad);
        } else if (adsOn) {
          Optimizer.prepareSessionAd();
        }
      });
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
    void refreshCrashes();
    void refreshSyncState();
  }, [refreshCrashes, refreshDiagnostics, refreshSyncState, setScreen]);

  const openPrivacy = useCallback(() => {
    overlayOriginRef.current = screenRef.current;
    setScreen('privacy');
    void refreshDiagnostics();
    void refreshCrashes();
    void refreshSyncState();
  }, [refreshCrashes, refreshDiagnostics, refreshSyncState, setScreen]);

  const openResilience = useCallback(() => {
    overlayOriginRef.current = screenRef.current;
    setScreen('resilience');
    void refreshDiagnostics();
    void refreshSyncState();
  }, [refreshDiagnostics, refreshSyncState, setScreen]);

  const closeOverlay = useCallback(() => {
    const origin = overlayOriginRef.current;
    if (origin === 'diagnostics') {
      setScreen('diagnostics');
    } else if (origin === 'active' && status?.active) {
      setScreen('active');
    } else if (origin === 'guide') {
      setScreen('guide');
    } else if (origin === 'privacy') {
      setScreen('privacy');
    } else if (origin === 'resilience') {
      setScreen('resilience');
    } else if (origin === 'paywall' && !licenseRef.current?.unlocked) {
      setScreen('paywall');
    } else {
      setScreen('setup');
    }
  }, [setScreen, status?.active]);

  const closePrivacy = useCallback(() => closeOverlay(), [closeOverlay]);
  const closeResilience = useCallback(() => closeOverlay(), [closeOverlay]);

  const restartWatcher = useCallback(async () => {
    if (restartingWatcher) {
      return;
    }
    setRestartingWatcher(true);
    try {
      const next = await Optimizer.restartWatcher();
      if (mountedRef.current) {
        setStatus(next);
        setNotice('Watcher restarted. It checks the battery every minute.');
      }
      // The tick runs on the main thread just after the command; refresh
      // once so the stale banner clears without waiting for the next frame.
      setTimeout(() => {
        void refresh();
      }, 900);
      void refreshDiagnostics();
    } catch (err) {
      setError(friendly(err));
    } finally {
      if (mountedRef.current) {
        setRestartingWatcher(false);
      }
    }
  }, [refresh, refreshDiagnostics, restartingWatcher]);

  const setStrictMode = useCallback(
    async (enabled: boolean) => {
      try {
        const next = await Optimizer.setStrictMode(enabled);
        if (!mountedRef.current) {
          return;
        }
        setStatus(next);
        if (enabled && !next.permissions.accessibility) {
          setNotice(
            'Strict mode saved. Turn on the QuickRecharge app blocker in Android settings to start prompts.',
          );
          await Optimizer.openAccessibilitySettings();
        } else if (enabled) {
          setNotice('Strict app blocking is on. Unused apps will ask before opening.');
        } else {
          setNotice('Strict app blocking is off. Safe mode is active.');
        }
        void refreshDiagnostics();
      } catch (err) {
        setError(friendly(err));
      }
    },
    [refreshDiagnostics],
  );

  const pauseBlocker = useCallback(
    async (minutes: number) => {
      try {
        const next = await Optimizer.pauseBlocker(minutes);
        if (!mountedRef.current) {
          return;
        }
        setStatus(next);
        setNotice(
          minutes > 0
            ? `App prompts paused for ${BLOCKER_PAUSE_MINUTES} minutes.`
            : 'App prompts resumed.',
        );
        void refreshDiagnostics();
      } catch (err) {
        setError(friendly(err));
      }
    },
    [refreshDiagnostics],
  );

  const openBatterySaver = useCallback(async () => {
    try {
      await Optimizer.openBatterySaverSettings();
    } catch (err) {
      setError(friendly(err));
    }
  }, []);

  const clearCrashes = useCallback(async () => {
    try {
      await Optimizer.clearCrashes();
      if (mountedRef.current) {
        setCrashes([]);
      }
      void refreshDiagnostics();
    } catch (err) {
      setError(friendly(err));
    }
  }, [refreshDiagnostics]);

  const setCrashReportsOptIn = useCallback(
    async (enabled: boolean) => {
      try {
        await Optimizer.setCrashReportsOptIn(enabled);
        const next = await Optimizer.getStatus();
        if (mountedRef.current) {
          setStatus(next);
        }
        void refreshDiagnostics();
        if (enabled && isCloudConfigured()) {
          await sync.sendDiagnostics(sync.currentSessionId() ?? undefined);
          await sync.flush();
          await refreshSyncState();
          setNotice('Crash reports on. Crash type events will upload with logs.');
        } else {
          setNotice(
            enabled
              ? 'Crash reports on. Only crash type and count are shared.'
              : 'Crash reports off. Existing logs are unchanged until you clear them.',
          );
        }
      } catch (err) {
        setError(friendly(err));
      }
    },
    [refreshDiagnostics, refreshSyncState],
  );

  const deleteMyData = useCallback(async () => {
    if (deleting) {
      return;
    }
    setDeleting(true);
    try {
      let cloudMessage = '';
      try {
        const cloud = await sync.deleteCloudData();
        if (cloud.attempted) {
          cloudMessage = cloud.ok
            ? ' Cloud rows deleted.'
            : ` ${cloud.message}`;
        }
      } catch {
        // Local delete still proceeds.
      }
      await Optimizer.deleteMyData();
      try {
        await AsyncStorage.clear();
      } catch {
        // Native prefs were already wiped.
      }
      await sync.resetLocal();
      if (mountedRef.current) {
        setSamples([]);
        setDiagnostics([]);
        setCrashes([]);
        setSummary(null);
        syncedStartRef.current = null;
        lastSampleAtRef.current = 0;
        setNotice(`All on-device data deleted.${cloudMessage}`);
      }
      await bootstrap(false);
      void refreshSyncState();
    } catch (err) {
      setError(friendly(err));
    } finally {
      if (mountedRef.current) {
        setDeleting(false);
      }
    }
  }, [bootstrap, deleting, refreshSyncState]);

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
      const localCrashes = (await Optimizer.getCrashes()).slice(-5);
      setCrashes(localCrashes);
      if (!isCloudConfigured()) {
        await Share.share({
          title: 'QuickRecharge diagnostics',
          message: JSON.stringify(
            {
              events: entries.slice(-80),
              crashes: localCrashes.map(crash => ({
                at: crash.at,
                kind: crash.kind,
                message: crash.message,
                stack: crash.stack.slice(0, 1500),
              })),
            },
            null,
            2,
          ),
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
    if (sponsor) {
      setScreen('sponsor');
      return;
    }
    setScreen('setup');
    Optimizer.showSessionAd();
  }, [setScreen, sponsor]);

  const closeSponsor = useCallback(() => {
    setSponsor(null);
    setScreen('setup');
  }, [setScreen]);

  const dismissNotice = useCallback(() => setNotice(null), []);

  const openPaywall = useCallback(() => {
    setScreen('paywall');
    void syncLicense();
  }, [setScreen, syncLicense]);

  const closePaywall = useCallback(() => {
    if (!licenseRef.current?.unlocked) {
      return;
    }
    setScreen('setup');
  }, [setScreen]);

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
          } else if (next.trialActive || next.entitlementValid) {
            setNotice(next.message || 'Free trial active.');
          } else {
            setNotice('Licence active on this device.');
          }
          if (next.entitlementValid || next.debugBypass) {
            await bootstrap();
          }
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
    crashes,
    syncState,
    device,
    summary,
    error,
    notice,
    starting,
    ending,
    licenseBusy,
    deleting,
    restartingWatcher,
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
    openPrivacy,
    closePrivacy,
    openResilience,
    closeResilience,
    restartWatcher,
    setStrictMode,
    pauseBlocker,
    openBatterySaver,
    deleteMyData,
    refreshCrashes,
    clearCrashes,
    setCrashReportsOptIn,
    sendLog,
    clearLog,
    retrySync,
    sponsor,
    finishSummary,
    closeSponsor,
    dismissNotice,
    openPaywall,
    closePaywall,
    beginPurchase,
    restorePurchase,
  };
}
