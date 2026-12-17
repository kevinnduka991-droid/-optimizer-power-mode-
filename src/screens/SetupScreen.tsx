import React from 'react';
import {Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {DotMatrix} from '../components/DotMatrix';
import {Header, Pill} from '../components/Header';
import {Panel} from '../components/Panel';
import {PrimaryButton} from '../components/PrimaryButton';
import {AppIcon} from '../components/AppIcon';
import {TARGET_MINUTES} from '../config';
import {formatDuration} from '../format';
import {colors, mono, type} from '../theme';
import type {NativeApp, OptimizerStatus} from '../types';

interface Props {
  status: OptimizerStatus | null;
  selected: string[];
  apps: NativeApp[];
  starting: boolean;
  onPick: () => void;
  onStart: () => void;
  onDiagnostics: () => void;
  onOpenGuide: () => void;
}

const DOT_COUNT = 30;
const DOT_MINUTES = Math.max(1, Math.ceil(TARGET_MINUTES / DOT_COUNT));
const TARGET_LABEL = formatDuration(TARGET_MINUTES).replace(' 00m', '');

const PERMISSIONS = [
  {key: 'accessibility' as const, title: 'App blocker'},
  {key: 'writeSettings' as const, title: 'Screen control'},
  {key: 'battery' as const, title: 'Stay awake'},
  {key: 'notifications' as const, title: 'Session status'},
];

function joinTitles(items: string[]): string {
  if (items.length <= 1) {
    return items[0] ?? '';
  }
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export function SetupScreen({
  status,
  selected,
  apps,
  starting,
  onPick,
  onStart,
  onDiagnostics,
  onOpenGuide,
}: Props) {
  const permissions = status?.permissions;
  const values: Record<string, boolean> = {
    accessibility: permissions?.accessibility ?? false,
    writeSettings: permissions?.writeSettings ?? false,
    battery: permissions?.batteryOptimizationIgnored ?? false,
    notifications: permissions?.notifications ?? false,
  };
  const missing = PERMISSIONS.filter(item => !values[item.key]).map(
    item => item.title,
  );
  const done = PERMISSIONS.length - missing.length;
  const allAccess = missing.length === 0;
  const selectedApps = apps.filter(app => selected.includes(app.packageName));
  const canStart =
    Boolean(permissions?.accessibility) && selected.length > 0 && !starting;

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}>
      <Header
        eyebrow="Optimizer / V7"
        title="Power Mode"
        right={<Pill label={`${TARGET_LABEL} target`} />}
      />

      <View style={styles.hero}>
        <Text style={styles.kicker}>KEEP THE PHONE ALIVE</Text>
        <Text style={styles.headline}>
          Six apps.{'\n'}
          <Text style={{color: colors.lime}}>Everything else waits.</Text>
        </Text>
        <Text style={styles.heroBody}>
          Pick the apps you need. Unlisted apps close. Calls, messages, the
          keyboard and the home screen keep working.
        </Text>
      </View>

      <Panel
        title="System access"
        right={`${done} / 4 ON`}
        accent={allAccess ? colors.lime : colors.orange}>
        {allAccess ? (
          <View style={styles.accessReady}>
            <View style={styles.accessCheck}>
              <Text style={styles.accessCheckText}>✓</Text>
            </View>
            <View style={styles.accessText}>
              <Text style={styles.accessTitle}>Everything is on</Text>
              <Text style={styles.accessDetail}>
                Blocker, screen control, background session and notifications
                are ready.
              </Text>
            </View>
          </View>
        ) : (
          <View>
            <Text style={styles.accessTitle}>
              {done === 0
                ? 'Permissions are off.'
                : 'Some access is still off.'}
            </Text>
            <Text style={styles.accessDetail}>
              {done === 0
                ? 'Power Mode cannot block apps or manage the battery until setup is complete.'
                : `Missing: ${joinTitles(missing)}.`}
            </Text>
            <PrimaryButton
              label="Open guided setup"
              variant="orange"
              small
              onPress={onOpenGuide}
              style={{marginTop: 14}}
            />
          </View>
        )}
      </Panel>

      <Panel title="The plan" right="ONE TAP">
        <View style={styles.stats}>
          <Stat value="6" label="APPS" />
          <Stat value={TARGET_LABEL} label="TARGET" accent />
          <Stat value="0" label="DISTRACTIONS" />
        </View>
        <View style={styles.matrixWrap}>
          <DotMatrix total={DOT_COUNT} filled={0} columns={15} dotSize={6} gap={4} />
          <Text style={styles.matrixCaption}>
            {DOT_COUNT} × {DOT_MINUTES} MIN • REAL TIME
          </Text>
        </View>
      </Panel>

      <Panel
        title="Allowed apps"
        right={`${selected.length} / 6`}
        accent={colors.lime}>
        {selectedApps.length === 0 ? (
          <Text style={styles.empty}>
            No apps yet. Pick the ones that matter for this stretch.
          </Text>
        ) : (
          <View style={styles.selectedRow}>
            {selectedApps.map(app => (
              <View key={app.packageName} style={styles.selectedApp}>
                <AppIcon app={app} size={46} />
                <Text style={styles.selectedLabel} numberOfLines={1}>
                  {app.label}
                </Text>
              </View>
            ))}
          </View>
        )}
        <PrimaryButton
          label={selected.length ? 'Edit apps' : 'Choose up to 6 apps'}
          variant="dark"
          small
          onPress={onPick}
          style={{marginTop: 14}}
        />
      </Panel>

      <View style={styles.startBlock}>
        <PrimaryButton
          label={starting ? 'Starting…' : 'Start Power Mode'}
          onPress={onStart}
          disabled={!canStart}
          loading={starting}
        />
        {!permissions?.accessibility ? (
          <Text style={[styles.startHint, styles.startHintWarn]}>
            Turn on the app blocker in guided setup before starting.
          </Text>
        ) : selected.length === 0 ? (
          <Text style={styles.startHint}>Pick at least one app first.</Text>
        ) : !allAccess ? (
          <Text style={[styles.startHint, styles.startHintWarn]}>
            Limited mode: {joinTitles(missing).toLowerCase()}{' '}
            {missing.length === 1 ? 'is' : 'are'} off.
          </Text>
        ) : (
          <Text style={styles.startHint}>
            {selected.length} app{selected.length === 1 ? '' : 's'} allowed.
            Everything else returns home.
          </Text>
        )}
      </View>

      <View style={styles.footer}>
        <Text style={styles.honest}>
          No app can promise ten hours. Optimizer makes the battery last
          measurably longer and steers toward the target.
        </Text>
        <Pressable onPress={onDiagnostics} accessibilityRole="button">
          <Text style={styles.link}>Diagnostics →</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

function Stat({
  value,
  label,
  accent,
}: {
  value: string;
  label: string;
  accent?: boolean;
}) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, accent && {color: colors.lime}]}>
        {value}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingBottom: 46,
  },
  hero: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 24,
  },
  kicker: {
    ...type.micro,
    color: colors.orange,
    marginBottom: 10,
  },
  headline: {
    ...type.h1,
    fontSize: 38,
    lineHeight: 41,
    letterSpacing: -1.4,
  },
  heroBody: {
    ...type.body,
    marginTop: 14,
    maxWidth: 340,
  },
  accessReady: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  accessCheck: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  accessCheckText: {
    color: colors.bg,
    fontSize: 14,
    fontWeight: '900',
    marginTop: -1,
  },
  accessText: {
    flex: 1,
  },
  accessTitle: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '700',
    color: colors.text,
  },
  accessDetail: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
    marginTop: 2,
  },
  stats: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  stat: {
    flex: 1,
  },
  statValue: {
    fontFamily: mono,
    fontSize: 25,
    fontWeight: '700',
    letterSpacing: -1,
    color: colors.text,
  },
  statLabel: {
    ...type.micro,
    marginTop: 3,
    color: colors.faint,
  },
  matrixWrap: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: 16,
    alignItems: 'center',
  },
  matrixCaption: {
    ...type.micro,
    fontSize: 8.5,
    color: colors.faint,
    marginTop: 12,
  },
  selectedRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginHorizontal: -4,
  },
  selectedApp: {
    width: '16.66%',
    paddingHorizontal: 4,
    alignItems: 'center',
    marginBottom: 8,
  },
  selectedLabel: {
    fontSize: 9.5,
    color: colors.muted,
    marginTop: 5,
    textAlign: 'center',
  },
  empty: {
    ...type.small,
    color: colors.muted,
  },
  startBlock: {
    paddingHorizontal: 20,
    paddingTop: 4,
  },
  startHint: {
    ...type.small,
    textAlign: 'center',
    marginTop: 10,
    paddingHorizontal: 12,
  },
  startHintWarn: {
    color: colors.orange,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 22,
    alignItems: 'center',
  },
  honest: {
    ...type.small,
    fontSize: 11.5,
    textAlign: 'center',
    color: colors.faint,
    lineHeight: 17,
    maxWidth: 330,
  },
  link: {
    fontFamily: mono,
    fontSize: 11,
    letterSpacing: 1,
    color: colors.lime,
    marginTop: 16,
    textTransform: 'uppercase',
  },
});
