import React from 'react';
import {Alert, ScrollView, StyleSheet, Text, View} from 'react-native';
import {Header, Pill} from '../components/Header';
import {Panel} from '../components/Panel';
import {PrimaryButton} from '../components/PrimaryButton';
import {formatClock, formatQueue} from '../format';
import {isCloudConfigured} from '../config';
import {colors, mono, type} from '../theme';
import type {SyncState} from '../sync/SyncClient';
import type {
  DeviceInfo,
  DiagnosticEntry,
  LicenseState,
  OptimizerStatus,
} from '../types';

interface Props {
  status: OptimizerStatus | null;
  diagnostics: DiagnosticEntry[];
  syncState: SyncState | null;
  device: DeviceInfo | null;
  license: LicenseState | null;
  onBack: () => void;
  onSend: () => Promise<void>;
  onClear: () => Promise<void>;
  onRetrySync: () => Promise<void>;
}

export function DiagnosticsScreen({
  status,
  diagnostics,
  syncState,
  device,
  license,
  onBack,
  onSend,
  onClear,
  onRetrySync,
}: Props) {
  const permissions = status?.permissions;
  const cloud = isCloudConfigured();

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
      </View>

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
          label="App blocker"
          value={permissions?.accessibility ? 'ON' : 'OFF'}
          ok={permissions?.accessibility}
        />
        <Row
          label="Screen control"
          value={permissions?.writeSettings ? 'GRANTED' : 'NOT GRANTED'}
          ok={permissions?.writeSettings}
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
          label="Recent window"
          value={`${status?.recentWindowMinutes ?? 30}m • ${status?.recentAppCount ?? 0} RECENT`}
          ok
        />
        <Row
          label="Licence"
          value={
            license?.unlocked
              ? license.debugBypass
                ? 'DEBUG BYPASS'
                : 'UNLOCKED'
              : 'LOCKED'
          }
          ok={Boolean(license?.unlocked)}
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
                  <Text style={[styles.logEvent, {color}]} numberOfLines={1}>
                    {entry.event}
                  </Text>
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
  logEvent: {
    fontFamily: mono,
    fontSize: 10.5,
    flex: 1,
    letterSpacing: 0.2,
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
