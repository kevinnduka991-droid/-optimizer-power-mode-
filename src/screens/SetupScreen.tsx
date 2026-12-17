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
  onPermission: (
    kind: 'accessibility' | 'writeSettings' | 'battery' | 'notifications',
  ) => void;
}

const DOT_COUNT = 30;
const DOT_MINUTES = Math.max(1, Math.ceil(TARGET_MINUTES / DOT_COUNT));
const TARGET_LABEL = formatDuration(TARGET_MINUTES).replace(' 00m', '');

const PERMISSIONS = [
  {
    key: 'accessibility' as const,
    title: 'App blocker',
    detail: 'Sends apps you did not pick back home. Reads no screen content.',
    action: 'Enable',
    required: true,
  },
  {
    key: 'writeSettings' as const,
    title: 'Screen control',
    detail: 'Lets Power Mode dim the screen and shorten the timeout.',
    action: 'Allow',
    required: false,
  },
  {
    key: 'battery' as const,
    title: 'Stay awake',
    detail: 'Asks Android not to kill the session in the background.',
    action: 'Allow',
    required: false,
  },
  {
    key: 'notifications' as const,
    title: 'Session status',
    detail: 'Shows a quiet live notification and the result at the end.',
    action: 'Allow',
    required: false,
  },
];

export function SetupScreen({
  status,
  selected,
  apps,
  starting,
  onPick,
  onStart,
  onDiagnostics,
  onPermission,
}: Props) {
  const permissions = status?.permissions;
  const values: Record<string, boolean> = {
    accessibility: permissions?.accessibility ?? false,
    writeSettings: permissions?.writeSettings ?? false,
    battery: permissions?.batteryOptimizationIgnored ?? false,
    notifications: permissions?.notifications ?? false,
  };
  const done = PERMISSIONS.filter(item => values[item.key]).length;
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

      <Panel title="System access" right={`${done} / 4 ON`} accent={colors.orange}>
        {PERMISSIONS.map((item, index) => {
          const on = values[item.key] ?? false;
          return (
            <Pressable
              key={item.key}
              onPress={() => onPermission(item.key)}
              accessibilityRole="button"
              accessibilityLabel={`${item.title}: ${on ? 'on' : 'needs access'}`}
              style={({pressed}) => [
                styles.permission,
                index === PERMISSIONS.length - 1 && styles.permissionLast,
                pressed && styles.pressed,
              ]}>
              <View
                style={[
                  styles.statusDot,
                  {backgroundColor: on ? colors.lime : colors.lineBright},
                ]}>
                {on ? <Text style={styles.check}>✓</Text> : null}
              </View>
              <View style={styles.permissionText}>
                <View style={styles.permissionTitleRow}>
                  <Text style={styles.permissionTitle}>{item.title}</Text>
                  {item.required && !on ? (
                    <Text style={styles.required}>REQUIRED</Text>
                  ) : null}
                </View>
                <Text style={styles.permissionDetail}>{item.detail}</Text>
              </View>
              <View
                style={[
                  styles.permissionAction,
                  on && styles.permissionActionDone,
                ]}>
                <Text
                  style={[
                    styles.permissionActionText,
                    on && {color: colors.muted},
                  ]}>
                  {on ? 'ON' : item.action}
                </Text>
              </View>
            </Pressable>
          );
        })}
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
          <Text style={styles.startHint}>
            Turn on the app blocker above before starting.
          </Text>
        ) : selected.length === 0 ? (
          <Text style={styles.startHint}>Pick at least one app first.</Text>
        ) : (
          <Text style={styles.startHint}>
            {selected.length} app{selected.length === 1 ? '' : 's'} allowed.
            Everything else returns home.
          </Text>
        )}
      </View>

      <View style={styles.footer}>
        <Text style={styles.honest}>
          No app can promise five hours. Optimizer makes the battery last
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
  permission: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  permissionLast: {
    borderBottomWidth: 0,
    paddingBottom: 4,
  },
  statusDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  check: {
    color: colors.bg,
    fontSize: 12,
    fontWeight: '900',
    marginTop: -1,
  },
  permissionText: {
    flex: 1,
    paddingRight: 10,
  },
  permissionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  permissionTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  required: {
    fontFamily: mono,
    fontSize: 8,
    letterSpacing: 1,
    color: colors.orange,
    marginLeft: 8,
    borderWidth: 1,
    borderColor: `${colors.orange}55`,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
  },
  permissionDetail: {
    fontSize: 11.5,
    lineHeight: 16,
    color: colors.muted,
  },
  permissionAction: {
    borderWidth: 1,
    borderColor: colors.lineBright,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  permissionActionDone: {
    borderColor: 'transparent',
  },
  permissionActionText: {
    fontFamily: mono,
    fontSize: 9,
    letterSpacing: 0.8,
    color: colors.textSoft,
    textTransform: 'uppercase',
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
  pressed: {
    opacity: 0.75,
  },
});
