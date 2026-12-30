import type {OptimizerStatus} from './types';

/** A healthy watcher ticks at least once a minute (battery broadcasts too). */
export const WATCHER_STALE_MS = 3 * 60_000;

export function watcherStale(
  status: OptimizerStatus | null,
  now = Date.now(),
): boolean {
  if (!status?.watcherRunning) {
    return false;
  }
  if (!status.watcherLastTick) {
    return true;
  }
  return now - status.watcherLastTick > WATCHER_STALE_MS;
}

export function watcherAgeLabel(
  status: OptimizerStatus | null,
  now = Date.now(),
): string {
  if (!status?.watcherRunning) {
    return 'STOPPED';
  }
  const last = status.watcherLastTick;
  if (!last) {
    return 'NO TICK YET';
  }
  const age = Math.max(0, Math.round((now - last) / 1000));
  if (age < 90) {
    return `${age}s AGO`;
  }
  return `${Math.round(age / 60)}m AGO`;
}

const EVENT_LABELS: Record<string, string> = {
  session_started: 'Power Mode started',
  session_ended: 'Power Mode ended',
  session_ended_notification: 'Ended from notification',
  session_start_failed: 'Could not start session',
  session_end_failed: 'Could not end session',
  session_start_locked: 'Start blocked (trial ended / locked)',
  session_ended_license_locked: 'Session ended (trial ended / locked)',
  session_ended_watcher_paused: 'Session ended (watcher paused)',
  session_ended_watcher_stopped: 'Session ended (watcher stopped)',
  session_stop_failed: 'Session stop failed',
  auto_started: 'Auto-started at 30%',
  auto_start_failed: 'Auto-start failed',
  auto_activation_launch_requested: 'Auto activation asked to open app',
  auto_activation_launch_failed: 'Auto activation launch failed',
  activation_ad_triggered: 'Activation ad loading first',
  activation_ad_skipped_locked: 'Activation ad skipped (locked)',
  ad_sdk_initialized: 'Ad SDK initialized',
  ad_sdk_init_failed: 'Ad SDK init failed',
  ad_load_failed: 'Activation ad failed to load',
  ad_load_timeout: 'Activation ad timed out',
  ad_shown: 'Activation ad shown',
  ad_impression: 'Activation ad impression',
  ad_dismissed: 'Activation ad dismissed',
  ad_show_failed: 'Activation ad failed to show',
  ad_dropped: 'Activation ad dropped',
  ad_overlay_failed: 'Ad overlay could not attach',
  prompt_needed: 'Unused app opened',
  prompt_shown: 'Allow prompt shown',
  prompt_allowed: 'Allowed for 30 minutes',
  prompt_dismissed_screen_off: 'Prompt cleared (screen off)',
  prompt_dismissed_mode_change: 'Prompt cleared (mode changed)',
  strict_mode_enabled: 'Strict app blocking turned on',
  strict_mode_disabled: 'Strict app blocking turned off',
  strict_mode_failed: 'Strict mode change failed',
  blocker_paused_notification: 'Prompts paused 30 min (notification)',
  blocker_resumed_notification: 'Prompts resumed (notification)',
  blocker_paused_manual: 'Prompts paused from the app',
  blocker_resumed_manual: 'Prompts resumed from the app',
  blocker_paused_tile: 'Prompts paused 30 min (Quick Settings)',
  blocker_resumed_tile: 'Prompts resumed (Quick Settings)',
  blocker_control_failed: 'Prompt pause change failed',
  tile_click_failed: 'Quick Settings tile tap failed',
  tile_update_failed: 'Quick Settings tile update failed',
  blocked: 'Kept optimised, sent Home',
  blocker_connected: 'App blocker connected',
  blocker_connect_failed: 'App blocker connect failed',
  blocker_event_failed: 'App blocker ignored an event error',
  blocker_destroyed: 'App blocker stopped',
  blocker_interrupted: 'App blocker interrupted',
  prompt_failed: 'Allow prompt could not be shown',
  watcher_sync_failed: 'Watcher sync failed',
  watcher_create_failed: 'Watcher could not start',
  watcher_tick_failed: 'Watcher tick failed (retrying)',
  watcher_command_failed: 'Watcher command failed',
  watcher_check_failed: 'Watcher check failed',
  watcher_start_blocked: 'Android blocked watcher start',
  watcher_restart_requested: 'Watcher restart requested',
  watcher_restart_failed: 'Watcher restart failed',
  watcher_refresh_failed: 'Notification refresh failed',
  boot_received: 'Phone booted / app updated',
  settings_restored: 'Your brightness / timeout restored',
  settings_recovered: 'Display settings recovered after kill',
  settings_write_denied: 'Screen control permission missing',
  settings_read_failed: 'Could not read display settings',
  settings_write_failed: 'Could not change display settings',
  settings_restore_denied: 'Could not restore (permission)',
  settings_restore_failed: 'Could not restore display settings',
  trim_scan_failed: 'Background scan failed',
  battery_read_failed: 'Battery reading failed',
  battery_listener_failed: 'Battery listener failed',
  write_settings_missing: 'No settings snapshot saved',
  recover_failed: 'Recovery check failed',
  status_failed: 'Status refresh failed',
  crash_reports_opted_in: 'Crash reports turned on',
  crash_reports_opted_out: 'Crash reports turned off',
  delete_stop_failed: 'Watcher stop failed during delete',
  delete_restore_failed: 'Restore failed during delete',
  purchase_attempt: 'Purchase tapped',
  purchase_failed: 'Purchase unavailable',
  restore_attempt: 'Restore tapped',
  restore_failed: 'Restore failed',
  sync_device_registered: 'Cloud device registered',
  sync_disabled_config: 'Cloud sync off (no config)',
  sync_unreachable: 'Cloud unreachable, will retry',
  sync_offline: 'Offline, queued',
  sync_flushed: 'Queue uploaded',
  sync_auth_failed: 'Cloud sign-in retry',
  sync_server_error: 'Cloud server error, will retry',
  sync_conflict_retry: 'Session conflict retried',
  sync_conflict: 'Session conflict',
  sync_rejected: 'Cloud rejected a row',
  sync_init_failed: 'Cloud start failed',
  device_registered: 'Cloud device registered',
  session_queued: 'Session queued',
  session_end_queued: 'Session end queued',
  samples_queued: 'Battery samples queued',
  diag_queued: 'Diagnostics queued',
  stale_local_session: 'Old local session closed',
  previous_session_abandoned: 'Previous session closed',
  stale_session_closed: 'Stale cloud session closed',
  session_uploaded: 'Session uploaded',
  queue_overflow: 'Old queue items dropped',
  retry_ok: 'Retry succeeded',
};

/** Plain-language label for an event code; raw code stays visible too. */
export function eventLabel(event: string): string {
  const known = EVENT_LABELS[event];
  if (known) {
    return known;
  }
  if (event.startsWith('crash:')) {
    return `Crash recorded (${event.slice(6)})`;
  }
  if (event.startsWith('sync_')) {
    const rest = event.slice(5).replace(/_/g, ' ');
    return `Sync: ${rest}`;
  }
  return event.replace(/_/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
}
