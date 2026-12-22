import AsyncStorage from '@react-native-async-storage/async-storage';
import {MAX_TELEMETRY_APP_COUNT, isCloudConfigured} from '../config';
import {Optimizer} from '../native/Optimizer';
import type {BatterySample, DeviceInfo, DiagnosticEntry} from '../types';
import {backoffMs, outbox} from './queue';
import {ApiError, apiRequest, clearAuth, currentAuth, ensureAuth} from './supabase';
import {uuid} from './uuid';

const INSTALL_KEY = 'optimizer.installation.v1';
const DEVICE_KEY = 'optimizer.device.v1';
const PENDING_KEY = 'optimizer.pending.v1';
const PENDING_FINISHED_KEY = 'optimizer.pendingFinished.v1';
const PENDING_SAMPLES_KEY = 'optimizer.pendingSamples.v1';

export interface SyncState {
  configured: boolean;
  ready: boolean;
  userId: string | null;
  deviceId: string | null;
  queueLength: number;
  lastError: string | null;
  lastFlushAt: number | null;
  uploadedSessions: number;
  uploadedSamples: number;
  uploadedLogs: number;
}

export interface StartSessionInput {
  startedAt: number;
  startLevel: number;
  targetMinutes: number;
  allowedAppCount: number;
}

export interface EndSessionInput {
  endedAt: number;
  endLevel: number;
}

interface PendingSession {
  id: string;
  startedAt: number;
  startLevel: number;
  targetMinutes: number;
  allowedAppCount: number;
  endedAt: number | null;
  endLevel: number | null;
  abandoned: boolean;
}

interface PendingSampleBatch {
  key: string;
  sessionId: string;
  rows: BatterySample[];
}

/**
 * Counts-only telemetry. App names never reach this class, by design.
 *
 * Every row carries a client-generated id. Retries upsert with
 * "ignore duplicates", so a lost response cannot create a second row.
 */
class SyncClient {
  private installationId: string | null = null;
  private deviceId: string | null = null;
  private readyPromise: Promise<boolean> | null = null;
  private flushPromise: Promise<void> | null = null;
  private sessionId: string | null = null;
  private pending: PendingSession | null = null;
  /** Finished sessions still waiting for upload, oldest first. */
  private finished: PendingSession[] = [];
  private pendingSamples: PendingSampleBatch[] = [];
  private pendingLoaded = false;
  private pendingLoadPromise: Promise<void> | null = null;
  private lastError: string | null = null;
  private lastFlushAt: number | null = null;
  private uploadedSessions = 0;
  private uploadedSamples = 0;
  private uploadedLogs = 0;
  private lastRetryNote = 0;

  async init(): Promise<void> {
    if (!isCloudConfigured()) {
      await this.note('sync_disabled_config');
      return;
    }
    await this.loadLocalState();
    try {
      const status = await Optimizer.getStatus();
      if (this.pending && this.pending.endedAt == null && !status.active) {
        // The app was killed and the session never came back. Do not leave a
        // row open forever: mark it abandoned, then retry the upload.
        this.pending.endedAt = Date.now();
        this.pending.abandoned = true;
        await this.savePending();
        await this.note('stale_local_session');
      }
      if (this.pending && this.pending.endedAt == null) {
        this.sessionId = this.pending.id;
      }
    } catch {
      // Native module unavailable at boot; the app shows a clear error.
    }
    try {
      if (await this.ensureReady()) {
        await this.flush();
      }
    } catch (error) {
      this.lastError = this.describe(error);
      await this.note('sync_init_failed');
    }
  }

  async state(): Promise<SyncState> {
    await outbox.load();
    if (!this.deviceId) {
      this.deviceId = await AsyncStorage.getItem(DEVICE_KEY);
    }
    let userId: string | null = null;
    try {
      userId = (await currentAuth())?.user_id ?? null;
    } catch {
      userId = null;
    }
    return {
      configured: isCloudConfigured(),
      ready: this.deviceId != null,
      userId,
      deviceId: this.deviceId,
      queueLength: outbox.size(),
      lastError: this.lastError,
      lastFlushAt: this.lastFlushAt,
      uploadedSessions: this.uploadedSessions,
      uploadedSamples: this.uploadedSamples,
      uploadedLogs: this.uploadedLogs,
    };
  }

  currentSessionId(): string | null {
    return this.sessionId;
  }

  /**
   * Delete this install's backend rows. RLS restricts the delete to the
   * anonymous owner; cascades remove sessions, battery samples and logs.
   * Never throws: Delete my data must still clear local data offline.
   */
  async deleteCloudData(): Promise<{
    attempted: boolean;
    ok: boolean;
    message: string;
  }> {
    if (!isCloudConfigured()) {
      return {
        attempted: false,
        ok: false,
        message: 'Cloud sync is not configured, so nothing was uploaded.',
      };
    }
    await this.loadLocalState();
    if (!this.deviceId) {
      this.deviceId = await AsyncStorage.getItem(DEVICE_KEY);
    }
    if (!this.deviceId) {
      return {attempted: false, ok: false, message: 'No cloud device to delete.'};
    }
    try {
      await ensureAuth();
      await apiRequest({
        method: 'DELETE',
        path: `/rest/v1/devices?id=eq.${this.deviceId}`,
        prefer: 'return=minimal',
      });
      return {attempted: true, ok: true, message: 'Cloud rows deleted.'};
    } catch (error) {
      return {
        attempted: true,
        ok: false,
        message: `Cloud delete will need a retry: ${this.describe(error)}`,
      };
    }
  }

  /** Forget every in-memory value after local storage is wiped. */
  async resetLocal(): Promise<void> {
    this.installationId = null;
    this.deviceId = null;
    this.readyPromise = null;
    this.flushPromise = null;
    this.sessionId = null;
    this.pending = null;
    this.finished = [];
    this.pendingSamples = [];
    this.pendingLoaded = false;
    this.pendingLoadPromise = null;
    this.lastError = null;
    this.lastFlushAt = null;
    this.uploadedSessions = 0;
    this.uploadedSamples = 0;
    this.uploadedLogs = 0;
    this.lastRetryNote = 0;
    await outbox.reset();
    try {
      await clearAuth();
    } catch {
      // Storage is already cleared by the caller.
    }
  }

  async startSession(input: StartSessionInput): Promise<void> {
    if (!isCloudConfigured()) {
      return;
    }
    await this.loadLocalState();
    // Refreshing status (or a JS reload) can call this again for a session
    // that native auto-started. Reuse the local record instead of abandoning
    // a healthy session and creating a duplicate row.
    if (
      this.pending &&
      this.pending.endedAt == null &&
      this.pending.startedAt === input.startedAt
    ) {
      this.sessionId = this.pending.id;
      // If the first upload failed offline, retry now without duplicating.
      void this.flush();
      return;
    }
    if (this.pending) {
      if (this.pending.endedAt == null) {
        this.pending.endedAt = Date.now();
        this.pending.abandoned = true;
        await this.note('previous_session_abandoned');
      }
      // Keep it until the upload succeeds. The old code replaced it here,
      // which lost a finished session when the network was down.
      this.finished.push(this.pending);
      await this.saveFinished();
    }
    const pending: PendingSession = {
      id: uuid(),
      startedAt: input.startedAt,
      startLevel: Math.max(0, Math.min(100, Math.round(input.startLevel))),
      targetMinutes: Math.max(1, Math.min(720, Math.round(input.targetMinutes))),
      // v8 has no allow-list. The wire column now carries the count of
      // recently used apps when the session began (clamped to a safe count).
      allowedAppCount: Math.max(
        0,
        Math.min(MAX_TELEMETRY_APP_COUNT, Math.round(input.allowedAppCount)),
      ),
      endedAt: null,
      endLevel: null,
      abandoned: false,
    };
    this.pending = pending;
    this.sessionId = pending.id;
    await this.savePending();
    await this.note('session_queued');
    // Deliberately not awaited by the UI: Power Mode starts instantly even
    // when the phone is offline.
    void this.flush();
  }

  async endSession(
    input: EndSessionInput,
    samples: BatterySample[],
  ): Promise<void> {
    await this.loadLocalState();
    if (!this.pending) {
      return;
    }
    this.pending.endedAt = input.endedAt;
    this.pending.endLevel = Math.max(
      0,
      Math.min(100, Math.round(input.endLevel)),
    );
    this.pending.abandoned = false;
    this.sessionId = null;
    await this.savePending();

    if (samples.length > 0) {
      const sessionId = this.pending.id;
      const key = `samples:${sessionId}:${samples[0]?.id ?? 'none'}:${samples[samples.length - 1]?.id ?? 'none'}`;
      if (!this.pendingSamples.some(batch => batch.key === key)) {
        this.pendingSamples.push({key, sessionId, rows: samples.slice(-500)});
        await this.savePendingSamples();
      }
    }
    await this.note('session_end_queued');
    void this.flush();
  }

  /** Periodic in-app sample sync; the native store stays the source of truth. */
  async sendBatterySamples(
    sessionId: string,
    samples: BatterySample[],
  ): Promise<void> {
    if (!isCloudConfigured() || samples.length === 0) {
      return;
    }
    if (!(await this.ensureReady())) {
      return;
    }
    // Queue the session row before its samples: the samples INSERT is bound
    // by an RLS policy that requires the session to exist already. Without
    // this, a sample captured at session start could reach the server first
    // and be rejected permanently (403) instead of waiting for its session.
    await this.materialisePending();
    const rows = samples.slice(-500);
    await outbox.enqueue({
      key: `samples:${sessionId}:${rows[0]?.id ?? 'none'}:${rows[rows.length - 1]?.id ?? 'none'}`,
      method: 'POST',
      path: '/rest/v1/battery_samples?on_conflict=id',
      body: rows.map(sample => ({
        id: sample.id,
        session_id: sessionId,
        level: Math.max(0, Math.min(100, Math.round(sample.level))),
        charging: Boolean(sample.charging),
        sampled_at: new Date(sample.at).toISOString(),
      })),
      prefer: 'resolution=ignore-duplicates,return=minimal',
    });
    await this.note('samples_queued', rows.length);
    void this.flush();
  }

  async sendDiagnostics(sessionId?: string): Promise<void> {
    if (!isCloudConfigured()) {
      return;
    }
    if (!(await this.ensureReady()) || !this.deviceId) {
      return;
    }
    let entries: DiagnosticEntry[] = [];
    try {
      entries = await Optimizer.getDiagnostics();
    } catch {
      return;
    }
    if (entries.length === 0) {
      return;
    }
    const rows = entries.slice(-200).map(entry => ({
      id: entry.id,
      device_id: this.deviceId,
      session_id: sessionId ?? null,
      payload: {
        event: entry.event,
        count: entry.count,
        at: entry.at,
        schema: 1,
      },
      created_at: new Date(entry.at).toISOString(),
    }));
    await outbox.enqueue({
      key: `diag:${rows[0]?.id ?? 'none'}:${rows[rows.length - 1]?.id ?? 'none'}`,
      method: 'POST',
      path: '/rest/v1/diagnostic_logs?on_conflict=id',
      body: rows,
      prefer: 'resolution=ignore-duplicates,return=minimal',
    });
    await this.note('diag_queued', rows.length);
    void this.flush();
  }

  async flush(): Promise<void> {
    if (!isCloudConfigured()) {
      return;
    }
    if (this.flushPromise) {
      return this.flushPromise;
    }
    this.flushPromise = this.runFlush();
    try {
      await this.flushPromise;
    } finally {
      this.flushPromise = null;
    }
  }

  private async runFlush(): Promise<void> {
    await outbox.load();
    // Ensure registration first: the Diagnostics retry button calls flush(),
    // and a pending registration must not be skipped just because the queue
    // is empty.
    if (!(await this.ensureReady())) {
      return;
    }
    // Turn locally recorded sessions/samples into idempotent queue items.
    // ensureReady early-returns once this install has a device id, so this
    // must run on every flush before the empty-queue check.
    await this.materialisePending();
    if (outbox.size() === 0) {
      return;
    }

    const dropped = outbox.takeDropCount();
    if (dropped > 0) {
      await this.note('queue_overflow', dropped);
    }

    let refreshed = false;
    let networkDown = false;

    // Sessions must exist before rows that reference them, regardless of
    // which JS callback happened to enqueue first.
    const priority = (key: string): number => {
      if (key.startsWith('stale:')) {
        return 0;
      }
      if (key.startsWith('session:')) {
        return 1;
      }
      if (key.startsWith('samples:')) {
        return 2;
      }
      if (key.startsWith('session-end:')) {
        return 3;
      }
      return 4;
    };
    const ordered = outbox
      .list()
      .sort((a, b) => priority(a.key) - priority(b.key) || a.createdAt - b.createdAt);
    for (const item of ordered) {
      if (Date.now() < item.nextAt) {
        continue;
      }
      try {
        await apiRequest({
          method: item.method,
          path: item.path,
          body: item.body,
          prefer: item.prefer,
        });
        await outbox.remove(item.key);
        this.lastFlushAt = Date.now();
        this.lastError = null;
        if (item.attempts > 0) {
          await this.note('retry_ok', item.attempts);
        }
        if (item.key.startsWith('session:')) {
          this.uploadedSessions += 1;
        } else if (item.key.startsWith('samples:')) {
          const rows = Array.isArray(item.body) ? item.body.length : 1;
          this.uploadedSamples += rows;
          await this.forgetPendingSample(item.key);
        } else if (item.key.startsWith('diag:')) {
          this.uploadedLogs += Array.isArray(item.body) ? item.body.length : 1;
        } else if (item.key.startsWith('session-end:')) {
          await this.clearPendingIfMatches(item.key.slice('session-end:'.length));
        }
      } catch (error) {
        this.lastError = this.describe(error);
        if (error instanceof ApiError && error.status === 401 && !refreshed) {
          refreshed = true;
          try {
            await ensureAuth(true);
            await outbox.defer(item.key, item.attempts, 0);
          } catch {
            await this.defer(item, 'sync_auth_failed');
          }
          continue;
        }

        if (
          error instanceof ApiError &&
          (error.status === 409 ||
            (error.status === 403 && item.key.startsWith('samples:')))
        ) {
          const recovered = await this.recoverConflict(item.key);
          await this.defer(item, recovered ? 'sync_conflict_retry' : 'sync_conflict');
          continue;
        }

        if (this.isPermanent(error)) {
          await outbox.remove(item.key);
          await this.note('sync_rejected');
          continue;
        }

        if (error instanceof ApiError && error.status >= 500) {
          await this.defer(item, 'sync_server_error');
          continue;
        }

        // Network / timeout: stop this pass, keep everything for later.
        networkDown = true;
        await this.defer(item, 'sync_offline');
        break;
      }
    }

    if (!networkDown) {
      await this.note('sync_flushed');
    }
  }

  /**
   * Registers the install (idempotent) and returns true when cloud calls can
   * be made. Never throws: a dead network must not stop Power Mode.
   */
  private async ensureReady(): Promise<boolean> {
    if (!isCloudConfigured()) {
      return false;
    }
    if (this.deviceId) {
      return true;
    }
    if (this.readyPromise) {
      return this.readyPromise;
    }
    this.readyPromise = (async () => {
      let phase = 'auth';
      try {
        const auth = await ensureAuth();
        const installationId = await this.getInstallationId();
        const device = await this.getDeviceInfo();
        // Insert if this install is new. "ignore-duplicates" is deliberate:
        // this table grants UPDATE only on brand/model/os_version/last_seen,
        // so PostgREST's merge-duplicates upsert is refused with 42501.
        phase = 'device_insert';
        const inserted = await apiRequest<Array<{id: string}>>({
          method: 'POST',
          path: '/rest/v1/devices?on_conflict=owner_id,installation_id&select=id',
          body: {
            owner_id: auth.user_id,
            installation_id: installationId,
            platform: 'android',
            brand: device.brand,
            model: device.model,
            os_version: device.osVersion,
            last_seen: new Date().toISOString(),
          },
          prefer: 'resolution=ignore-duplicates,return=representation',
          // Pin the same session whose user_id is in the body. Re-resolving
          // auth here could send a different anonymous token after a race,
          // and RLS would reject the row with 403:42501.
          session: auth,
        });
        let id = Array.isArray(inserted) ? inserted[0]?.id : null;
        if (!id) {
          // Already registered: refresh the allowed metadata columns and read
          // the existing row id. Never rewrite owner_id/installation_id.
          phase = 'device_update';
          const updated = await apiRequest<Array<{id: string}>>({
            method: 'PATCH',
            path:
              `/rest/v1/devices?owner_id=eq.${auth.user_id}` +
              `&installation_id=eq.${encodeURIComponent(installationId)}` +
              '&select=id',
            body: {
              brand: device.brand,
              model: device.model,
              os_version: device.osVersion,
              last_seen: new Date().toISOString(),
            },
            prefer: 'return=representation',
            session: auth,
          });
          id = Array.isArray(updated) ? updated[0]?.id : null;
        }
        if (!id) {
          phase = 'device_lookup';
          const found = await apiRequest<Array<{id: string}>>({
            method: 'GET',
            path:
              `/rest/v1/devices?owner_id=eq.${auth.user_id}` +
              `&installation_id=eq.${encodeURIComponent(installationId)}` +
              '&select=id',
            session: auth,
          });
          id = Array.isArray(found) ? found[0]?.id : null;
        }
        if (!id) {
          throw new ApiError(500, 'device_shape', 'Device registration returned no id');
        }
        this.deviceId = id;
        await AsyncStorage.setItem(DEVICE_KEY, id);
        phase = 'device_ready';
        await this.loadLocalState();
        await this.materialisePending();
        await this.note('device_registered');
        return true;
      } catch (error) {
        this.lastError = `${phase}:${this.describe(error)}`.slice(0, 160);
        await this.note('sync_unreachable');
        return false;
      } finally {
        this.readyPromise = null;
      }
    })();
    return this.readyPromise;
  }

  /** Turns locally recorded state into idempotent queue items. */
  private async materialisePending(): Promise<void> {
    if (!this.deviceId) {
      return;
    }
    const all = [
      ...this.finished,
      ...(this.pending ? [this.pending] : []),
    ];
    for (const pending of all) {
      if (pending.endedAt == null) {
        // A just-started session must not collide with a stale active row.
        await outbox.enqueue({
          key: `stale:${pending.id}`,
          method: 'PATCH',
          path:
            `/rest/v1/sessions?device_id=eq.${this.deviceId}` +
            `&status=eq.active&id=neq.${pending.id}`,
          body: {
            status: 'abandoned',
            ended_at: new Date(pending.startedAt).toISOString(),
          },
          prefer: 'return=minimal',
        });
      }
      await outbox.enqueue({
        key: `session:${pending.id}`,
        method: 'POST',
        path: '/rest/v1/sessions?on_conflict=id',
        body: {
          id: pending.id,
          device_id: this.deviceId,
          status: 'active',
          started_at: new Date(pending.startedAt).toISOString(),
          ended_at: null,
          start_level: pending.startLevel,
          end_level: null,
          target_minutes: pending.targetMinutes,
          allowed_app_count: pending.allowedAppCount,
        },
        prefer: 'resolution=ignore-duplicates,return=minimal',
      });
      if (pending.endedAt != null) {
        await outbox.enqueue({
          key: `session-end:${pending.id}`,
          method: 'PATCH',
          path: `/rest/v1/sessions?id=eq.${pending.id}&status=eq.active`,
          body: {
            status: pending.abandoned ? 'abandoned' : 'completed',
            ended_at: new Date(pending.endedAt).toISOString(),
            end_level: pending.abandoned ? null : pending.endLevel,
          },
          prefer: 'return=minimal',
        });
      }
    }
    for (const batch of this.pendingSamples) {
      await outbox.enqueue({
        key: batch.key,
        method: 'POST',
        path: '/rest/v1/battery_samples?on_conflict=id',
        body: batch.rows.map(sample => ({
          id: sample.id,
          session_id: batch.sessionId,
          level: Math.max(0, Math.min(100, Math.round(sample.level))),
          charging: Boolean(sample.charging),
          sampled_at: new Date(sample.at).toISOString(),
        })),
        prefer: 'resolution=ignore-duplicates,return=minimal',
      });
    }
  }

  private async recoverConflict(key: string): Promise<boolean> {
    if (!key.startsWith('session:') || !this.deviceId) {
      return false;
    }
    const id = key.slice('session:'.length);
    try {
      await outbox.enqueue({
        key: `stale:${id}`,
        method: 'PATCH',
        path:
          `/rest/v1/sessions?device_id=eq.${this.deviceId}` +
          `&status=eq.active&id=neq.${id}`,
        body: {status: 'abandoned', ended_at: new Date().toISOString()},
        prefer: 'return=minimal',
      });
      await this.note('stale_session_closed');
      return true;
    } catch {
      return false;
    }
  }

  private isPermanent(error: unknown): boolean {
    if (!(error instanceof ApiError)) {
      return false;
    }
    if (error.status === 0) {
      return false;
    }
    if ([401, 408, 409, 429].includes(error.status)) {
      return false;
    }
    return error.status >= 400 && error.status < 500;
  }

  private async defer(item: {key: string; attempts: number}, event: string) {
    const attempts = item.attempts + 1;
    await outbox.defer(item.key, attempts, Date.now() + backoffMs(attempts));
    if (Date.now() - this.lastRetryNote > 60_000) {
      this.lastRetryNote = Date.now();
      await this.note(event, attempts);
    }
  }

  private async getInstallationId(): Promise<string> {
    if (this.installationId) {
      return this.installationId;
    }
    const stored = await AsyncStorage.getItem(INSTALL_KEY);
    if (stored) {
      this.installationId = stored;
      return stored;
    }
    const fresh = uuid();
    await AsyncStorage.setItem(INSTALL_KEY, fresh);
    this.installationId = fresh;
    return fresh;
  }

  private async getDeviceInfo(): Promise<DeviceInfo> {
    try {
      return await Optimizer.getDeviceInfo();
    } catch {
      return {
        brand: 'unknown',
        model: 'unknown',
        osVersion: 'unknown',
        apiLevel: 0,
      };
    }
  }

  private async loadLocalState(): Promise<void> {
    if (this.pendingLoaded) {
      return;
    }
    if (!this.pendingLoadPromise) {
      // One shared load so concurrent callers (auto-start detection vs end)
      // never race and overwrite freshly written pending state.
      this.pendingLoadPromise = (async () => {
        try {
          const raw = await AsyncStorage.getItem(PENDING_KEY);
          if (raw) {
            this.pending = JSON.parse(raw) as PendingSession;
          }
        } catch {
          this.pending = null;
        }
        try {
          const raw = await AsyncStorage.getItem(PENDING_FINISHED_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as PendingSession[];
            this.finished = Array.isArray(parsed)
              ? parsed.filter(
                  item =>
                    item != null &&
                    typeof item.id === 'string' &&
                    typeof item.startedAt === 'number',
                )
              : [];
          }
        } catch {
          this.finished = [];
        }
        try {
          const raw = await AsyncStorage.getItem(PENDING_SAMPLES_KEY);
          if (raw) {
            const parsed = JSON.parse(raw) as PendingSampleBatch[];
            this.pendingSamples = Array.isArray(parsed) ? parsed : [];
          }
        } catch {
          this.pendingSamples = [];
        }
        if (!this.sessionId && this.pending && this.pending.endedAt == null) {
          this.sessionId = this.pending.id;
        }
        this.pendingLoaded = true;
      })();
    }
    try {
      await this.pendingLoadPromise;
    } finally {
      if (this.pendingLoaded) {
        this.pendingLoadPromise = null;
      }
    }
  }

  private async savePending(): Promise<void> {
    if (this.pending) {
      await AsyncStorage.setItem(PENDING_KEY, JSON.stringify(this.pending));
    } else {
      await AsyncStorage.removeItem(PENDING_KEY);
    }
  }

  private async saveFinished(): Promise<void> {
    if (this.finished.length === 0) {
      await AsyncStorage.removeItem(PENDING_FINISHED_KEY);
      return;
    }
    // A generous cap: each entry is only a few dozen bytes.
    this.finished = this.finished.slice(-50);
    await AsyncStorage.setItem(
      PENDING_FINISHED_KEY,
      JSON.stringify(this.finished),
    );
  }

  private async savePendingSamples(): Promise<void> {
    if (this.pendingSamples.length === 0) {
      await AsyncStorage.removeItem(PENDING_SAMPLES_KEY);
      return;
    }
    await AsyncStorage.setItem(
      PENDING_SAMPLES_KEY,
      JSON.stringify(this.pendingSamples),
    );
  }

  private async clearPendingIfMatches(id: string): Promise<void> {
    let changed = false;
    if (this.pending?.id === id) {
      this.pending = null;
      this.sessionId = null;
      await this.savePending();
      changed = true;
    }
    const before = this.finished.length;
    this.finished = this.finished.filter(item => item.id !== id);
    if (this.finished.length !== before) {
      await this.saveFinished();
      changed = true;
    }
    if (changed) {
      await this.note('session_uploaded');
    }
  }

  private async forgetPendingSample(key: string): Promise<void> {
    const before = this.pendingSamples.length;
    this.pendingSamples = this.pendingSamples.filter(batch => batch.key !== key);
    if (this.pendingSamples.length !== before) {
      await this.savePendingSamples();
    }
  }

  private describe(error: unknown): string {
    if (error instanceof ApiError) {
      const detail = error.message ? ` ${error.message}` : '';
      return `${error.status}:${error.code}${detail}`.slice(0, 120);
    }
    if (error instanceof Error) {
      return error.message.slice(0, 120);
    }
    return 'unknown_error';
  }

  private async note(event: string, count = 1): Promise<void> {
    try {
      await Optimizer.logEvent(event, count);
    } catch {
      // Diagnostics must never break the caller.
    }
  }
}

export const sync = new SyncClient();
