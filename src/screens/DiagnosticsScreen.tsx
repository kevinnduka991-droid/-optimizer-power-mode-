import React from 'react';
import {Alert, Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {Header, Pill} from '../components/Header';
import {Panel} from '../components/Panel';
import {PrimaryButton} from '../components/PrimaryButton';
import {formatClock, formatQueue} from '../format';
import {
  eventLabel,
  watcherAgeLabel,
  watcherStale,
} from '../health';
import {isCloudConfigured} from '../config';
import {colors, mono, type} from '../theme';
import type {SyncState} from '../sync/SyncClient';
import type {
  CrashRecord,
  DeviceInfo,
  DiagnosticEntry,
  LicenseState,
  OptimizerStatus,
} from '../types';

interface Props {
  status: OptimizerStatus | null;
  diagnostics: DiagnosticEntry[];
  crashes: CrashRecord[];
  syncState: SyncState | null;
  device: DeviceInfo | null;
  license: LicenseState | null;
  onBack: () => void;
  onSend: () => Promise<void>;
  onClear: () => Promise<void>;
  onRetrySync: () => Promise<void>;
  onOpenPrivacy: () => void;
  onOpenResilience: () => void;
  onRestartWatcher: () => Promise<void>;
  onSetCrashOptIn: (enabled: boolean) => Promise<void>;
}

export function DiagnosticsScreen({
  status,
  diagnostics,
  crashes,
  syncState,
  device,
  license,
  onBack,
  onSend,
  onClear,
  onRetrySync,
  onOpenPrivacy,
  onOpenResilience,
  onRestartWatcher,
  onSetCrashOptIn,
}: Props) {
  const permissions = status?.permissions;
  const cloud = isCloudConfigured();
  const stale = watcherStale(status);
  const crashOptIn = Boolean(status?.crashReportsOptIn);

  const confirmClear = () => {
    Alert.alert(
      'Clear diagnostics?',
      'This only clears the on-device log. Anything already sent stays in the backend.',
      [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Clear',
          style: 'destructive',
          onPress: () => {
            void onClear();
          },
        },
      ],
    );
  };

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}>
      <Header
        eyebrow="On-device log"
        title="Diagnostics"
        onBack={onBack}
        right={
          <Pill
            label={cloud ? (syncState?.ready ? 'Cloud on' : 'Cloud off') : 'Local only'}
            color={cloud && syncState?.ready ? colors.lime : colors.orange}
          />
        }
      />

      <View style={styles.privacy}>
        <Text style={styles.privacyTitle}>COUNTS ONLY</Text>
        <Text style={styles.privacyBody}>
          This log stores event names and numbers. It never records app names,
          screen content, keystrokes, locations or the apps you open.
        </Text>
        <View style={styles.linkRow}>
          <Pressable onPress={onOpenPrivacy} accessibilityRole="button">
            <Text style={styles.privacyLink}>Privacy & data →</Text>
          </Pressable>
          <Pressable onPress={onOpenResilience} accessibilityRole="button">
            <Text style={styles.privacyLink}>Keep watcher alive →</Text>
          </Pressable>
        </View>
      </View>

      <Panel
        title="Trust & recovery"
        right={stale ? 'WATCHER STALE' : 'HEALTHY'}
        accent={stale ? colors.orange : colors.lime}>
        <Text style={styles.help}>
          If an OEM battery manager freezes the background watcher, Power Mode
          misses the 30% start. Restart it here after allowing QuickRecharge to run
          unrestricted; the guide explains per-brand settings.
        </Text>
        <View style={styles.actionRow}>
          <PrimaryButton
            label="Restart watcher"
            small
            onPress={() => {
              void onRestartWatcher();
            }}
            style={{flex: 1}}
          />
          <PrimaryButton
            label="OEM guide"
            variant="dark"
            small
            onPress={onOpenResilience}
            style={{flex: 1}}
          />
        </View>
        <View style={styles.toggleRow}>
          <View style={{flex: 1}}>
            <Text style={styles.toggleTitle}>Crash reports (optional)</Text>
            <Text style={styles.toggleBody}>
              Off by default. Only crash type + count are recorded for upload;
              stack traces stay on this phone.
            </Text>
          </View>
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{checked: crashOptIn}}
            accessibilityLabel="Crash reports opt in"
            onPress={() => {
              void onSetCrashOptIn(!crashOptIn);
            }}
            style={[
              styles.toggle,
              {backgroundColor: crashOptIn ? colors.lime : colors.surfaceRaised},
            ]}>
            <Text
              style={[
                styles.toggleText,
                {color: crashOptIn ? colors.bg : colors.muted},
              ]}>
              {crashOptIn ? 'ON' : 'OFF'}
            </Text>
          </Pressable>
        </View>
        <Text style={styles.crashNote}>
          {crashes.length === 0
            ? 'No crashes stored on this phone.'
            : `${crashes.length} crash record${crashes.length === 1 ? '' : 's'} kept locally (max 5).`}
        </Text>
      </Panel>

      <Panel title="Send to the developer" right="RETAINED 200 EVENTS">
        <Text style={styles.help}>
          If something fails on the phone, send this log. It uploads counts to
          your own Supabase project. Offline, it waits in the queue and retries
          safely.
        </Text>
        <View style={styles.actionRow}>
          <PrimaryButton
            label="Send log"
            small
            onPress={() => {
              void onSend();
            }}
            style={{flex: 1}}
          />
          <PrimaryButton
            label="Clear"
            variant="dark"
            small
            onPress={confirmClear}
            style={{flex: 1}}
          />
        </View>
      </Panel>

      <Panel title="Environment" right={device ? `API ${device.apiLevel}` : '—'}>
        <Row
          label="Strict app blocking"
          value={
            status?.strictBlockingActive
              ? status?.blockerPaused
                ? 'STRICT · PROMPTS PAUSED'
                : 'STRICT · ACTIVE'
              : status?.strictModeEnabled
                ? 'STRICT · ACCESSIBILITY OFF'
                : 'OFF · SAFE MODE'
          }
          ok={
            status?.strictModeEnabled
              ? Boolean(status?.strictBlockingActive)
              : true
          }
        />
        <Row
          label="Accessibility service"
          value={permissions?.accessibility ? 'ON' : 'OFF (OPTIONAL)'}
          ok={Boolean(permissions?.accessibility) || !status?.strictModeEnabled}
        />
        <Row
          label="Screen control"
          value={permissions?.writeSettings ? 'GRANTED' : 'NOT GRANTED'}
          ok={permissions?.writeSettings}
        />
        <Row
          label="System Battery Saver"
          value={status?.batterySaverOn ? 'ON' : 'OFF'}
          ok={Boolean(status?.batterySaverOn)}
        />
        <Row
          label="Battery exemption"
          value={
            permissions?.batteryOptimizationIgnored ? 'IGNORED' : 'OPTIMISED'
          }
          ok={permissions?.batteryOptimizationIgnored}
        />
        <Row
          label="Notifications"
          value={permissions?.notifications ? 'ON' : 'OFF'}
          ok={permissions?.notifications}
        />
        <Row
          label="Auto-start watcher"
          value={
            status?.autoStartSuppressed
              ? `PAUSED BELOW ${status.autoStartLevel}%`
              : status?.watcherRunning
                ? `ON AT ${status.autoStartLevel}%`
                : 'OFF'
          }
          ok={Boolean(status?.watcherRunning) && !status?.autoStartSuppressed}
        />
        <Row
          label="Watcher last tick"
          value={watcherAgeLabel(status)}
          ok={Boolean(status?.watcherRunning) && !stale}
        />
        <Row
          label="Crash reports"
          value={crashOptIn ? 'OPTED IN' : 'OFF (LOCAL)'}
          ok
        />
        <Row
          label="Recent window"
          value={`${status?.recentWindowMinutes ?? 30}m • ${status?.recentAppCount ?? 0} RECENT`}
          ok
        />
        <Row
          label="Trial & licence"
          value={
            license?.debugBypass
              ? 'DEBUG BYPASS'
              : license?.entitlementValid
                ? 'LICENSED'
                : license?.trialActive
                  ? `TRIAL · ${license.trialDaysLeft}D LEFT`
                  : license?.trialExpired
                    ? 'TRIAL ENDED'
                    : 'LOCKED'
          }
          ok={Boolean(license?.unlocked)}
        />
        <Row
          label="Payments"
          value={license?.paymentsOpen ? 'OPEN' : 'NOT OPEN YET'}
          ok={Boolean(license?.paymentsOpen)}
        />
        <Row label="Cloud sync" value={cloud ? 'CONFIGURED' : 'NOT CONFIGURED'} ok={cloud} />
        <Row
          label="Sync identity"
          value={
            syncState?.ready
              ? `${(syncState.userId ?? 'anon').slice(0, 8)}…`
              : 'PENDING'
          }
          ok={syncState?.ready}
        />
        <Row
          label="Upload queue"
          value={formatQueue(syncState?.queueLength ?? 0).toUpperCase()}
          ok={(syncState?.queueLength ?? 0) === 0}
        />
        <Row
          label="Last upload"
          value={
            syncState?.lastFlushAt
              ? formatClock(syncState.lastFlushAt)
              : 'NEVER'
          }
          ok={Boolean(syncState?.lastFlushAt)}
        />
        <Row
          label="Device"
          value={
            device
              ? `${device.brand} ${device.model}`.slice(0, 28)
              : 'UNKNOWN'
          }
          ok={Boolean(device)}
        />
        {syncState?.lastError ? (
          <Row label="Last sync error" value={syncState.lastError} ok={false} />
        ) : null}
        {cloud ? (
          <PrimaryButton
            label="Retry sync now"
            variant="dark"
            small
            onPress={() => {
              void onRetrySync();
            }}
            style={{marginTop: 14}}
          />
        ) : null}
      </Panel>

      <Panel title="Event log" right={`${diagnostics.length} ENTRIES`}>
        {diagnostics.length === 0 ? (
          <Text style={styles.empty}>No events recorded yet.</Text>
        ) : (
          <View style={styles.logList}>
            {[...diagnostics].reverse().map(entry => {
              const color = entry.event.startsWith('sync')
                ? colors.orangeSoft
                : entry.event.startsWith('blocked')
                  ? colors.lime
                  : colors.textSoft;
              return (
                <View key={entry.id} style={styles.logRow}>
                  <Text style={styles.logTime}>{formatClock(entry.at)}</Text>
                  <View style={styles.logText}>
                    <Text
                      style={[styles.logEvent, {color}]}
                      numberOfLines={1}>
                      {eventLabel(entry.event)}
                    </Text>
                    <Text style={styles.logCode} numberOfLines={1}>
                      {entry.event}
                    </Text>
                  </View>
                  <Text style={styles.logCount}>×{entry.count}</Text>
                </View>
              );
            })}
          </View>
        )}
      </Panel>

      <Text style={styles.footnote}>
        Logs are capped at 200 events on the phone. Sending the same batch
        twice is safe: rows use client ids, so duplicates are ignored.
      </Text>
    </ScrollView>
  );
}

function Row({
  label,
  value,
  ok,
}: {
  label: string;
  value: string;
  ok?: boolean;
}) {
  return (
    <View style={styles.row}>
      <View
        style={[
          styles.rowDot,
          {backgroundColor: ok ? colors.lime : colors.orange},
        ]}
      />
      <Text style={styles.rowLabel}>{label}</Text>
      <Text
        style={[styles.rowValue, {color: ok ? colors.textSoft : colors.orange}]}
        numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingBottom: 44,
  },
  privacy: {
    marginHorizontal: 20,
    marginBottom: 14,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: `${colors.lime}33`,
    backgroundColor: `${colors.lime}08`,
  },
  privacyTitle: {
    fontFamily: mono,
    fontSize: 10,
    letterSpacing: 1.5,
    color: colors.lime,
    marginBottom: 5,
  },
  privacyBody: {
    ...type.small,
    fontSize: 11.5,
    lineHeight: 17,
    color: colors.textSoft,
  },
  linkRow: {
    flexDirection: 'row',
    gap: 20,
    marginTop: 10,
  },
  privacyLink: {
    fontFamily: mono,
    fontSize: 10.5,
    letterSpacing: 0.6,
    color: colors.lime,
    textTransform: 'uppercase',
  },
  help: {
    ...type.small,
    fontSize: 11.5,
    lineHeight: 17,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 9,
    marginTop: 14,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  toggleTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  toggleBody: {
    ...type.small,
    fontSize: 10.5,
    lineHeight: 15,
    color: colors.muted,
    marginTop: 2,
  },
  toggle: {
    minWidth: 58,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    alignItems: 'center',
  },
  toggleText: {
    fontFamily: mono,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  crashNote: {
    ...type.small,
    fontSize: 10.5,
    color: colors.faint,
    marginTop: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  rowDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    marginRight: 9,
  },
  rowLabel: {
    flex: 1,
    fontSize: 12,
    color: colors.muted,
  },
  rowValue: {
    fontFamily: mono,
    fontSize: 10.5,
    letterSpacing: 0.4,
    maxWidth: '55%',
    textAlign: 'right',
  },
  logList: {
    marginTop: -4,
  },
  logRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  logTime: {
    fontFamily: mono,
    fontSize: 9.5,
    color: colors.faint,
    width: 58,
  },
  logText: {
    flex: 1,
    marginRight: 6,
  },
  logEvent: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '600',
  },
  logCode: {
    fontFamily: mono,
    fontSize: 8.5,
    color: colors.faint,
    letterSpacing: 0.2,
    marginTop: 1,
  },
  logCount: {
    fontFamily: mono,
    fontSize: 10,
    color: colors.muted,
    marginLeft: 8,
  },
  empty: {
    ...type.small,
    color: colors.faint,
  },
  footnote: {
    ...type.small,
    fontSize: 10.5,
    color: colors.faint,
    paddingHorizontal: 24,
    textAlign: 'center',
    lineHeight: 16,
    marginTop: 2,
  },
});
