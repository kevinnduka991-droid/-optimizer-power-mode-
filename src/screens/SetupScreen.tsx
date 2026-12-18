import React from 'react';
import {Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {DotMatrix} from '../components/DotMatrix';
import {Header, Pill} from '../components/Header';
import {Panel} from '../components/Panel';
import {PrimaryButton} from '../components/PrimaryButton';
import {
  AUTO_START_LEVEL,
  RECENT_WINDOW_MINUTES,
  TARGET_MINUTES,
} from '../config';
import {formatDuration} from '../format';
import {watcherStale} from '../health';
import {colors, mono, type} from '../theme';
import type {LicenseState, OptimizerStatus} from '../types';

interface Props {
  status: OptimizerStatus | null;
  license: LicenseState | null;
  starting: boolean;
  onStart: () => void;
  onDiagnostics: () => void;
  onOpenGuide: () => void;
  onOpenPaywall: () => void;
  onOpenPrivacy: () => void;
  onOpenResilience: () => void;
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
  license,
  starting,
  onStart,
  onDiagnostics,
  onOpenGuide,
  onOpenPaywall,
  onOpenPrivacy,
  onOpenResilience,
}: Props) {
  const permissions = status?.permissions;
  const staleWatcher = watcherStale(status);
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
  const canStart =
    Boolean(permissions?.accessibility) &&
    Boolean(license?.unlocked) &&
    !starting;

  const autoStartTitle = status?.watcherPaused
    ? 'Watcher paused'
    : !status?.permissions.accessibility
      ? 'Blocker off — watcher stopped'
      : status?.autoStartSuppressed
        ? 'Auto-start paused'
        : status?.charging && (status?.batteryLevel ?? 100) <= AUTO_START_LEVEL
          ? 'Charging — waiting'
          : status?.watcherRunning
            ? 'Armed for 30%'
            : 'Starting watcher…';
  const autoStartBody = status?.watcherPaused
    ? 'Your data was deleted. Start Power Mode manually or open Keep alive to restart the 30% watcher.'
    : !status?.permissions.accessibility
      ? 'Turn on the app blocker in guided setup so the 30% watcher can run.'
      : status?.autoStartSuppressed
        ? 'You ended Power Mode at or below 30%. Charge above 30% to re-arm auto-start, or start manually.'
        : status?.charging
          ? 'Auto-start waits until the charger is unplugged. Above 30% it stays armed for the drop to 30%.'
          : 'Power Mode starts itself when the battery reaches 30% — never above. The ongoing notification keeps the watcher alive.';
  const recentCount = status?.recentAppCount ?? 0;

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}>
      <Header
        eyebrow="QuickRecharge / V8"
        title="Power Mode"
        right={<Pill label={`${TARGET_LABEL} target`} />}
      />

      <View style={styles.hero}>
        <Text style={styles.kicker}>KEEP THE PHONE ALIVE</Text>
        <Text style={styles.headline}>
          Every app.{'\n'}
          <Text style={{color: colors.lime}}>Only what you use.</Text>
        </Text>
        <Text style={styles.heroBody}>
          Power Mode starts on its own at {AUTO_START_LEVEL}%. Apps you opened
          or allowed in the last {RECENT_WINDOW_MINUTES} minutes open freely.
          Anything else asks first — keep it optimised and it returns Home.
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
                Blocker, screen control, background auto-start and notifications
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
                ? 'Power Mode cannot watch apps or manage the battery until setup is complete.'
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

      <Panel title="The plan" right="NO ALLOW LIST">
        <View style={styles.stats}>
          <Stat value={`${AUTO_START_LEVEL}%`} label="AUTO-START" accent />
          <Stat value={`${RECENT_WINDOW_MINUTES}m`} label="RECENT WINDOW" />
          <Stat value={TARGET_LABEL} label="TARGET" />
        </View>
        <View style={styles.matrixWrap}>
          <DotMatrix total={DOT_COUNT} filled={0} columns={15} dotSize={6} gap={4} />
          <Text style={styles.matrixCaption}>
            {DOT_COUNT} × {DOT_MINUTES} MIN • REAL TIME
          </Text>
        </View>
      </Panel>

      <Panel
        title="Auto-start"
        right={`${status?.batteryLevel ?? '—'}% NOW`}
        accent={
          status?.autoStartSuppressed || status?.watcherPaused
            ? colors.orange
            : colors.lime
        }>
        <View style={styles.autoTop}>
          <Text style={styles.autoValue}>{AUTO_START_LEVEL}%</Text>
          <View style={styles.autoText}>
            <Text style={styles.autoTitle}>{autoStartTitle}</Text>
            <Text style={styles.autoBody}>{autoStartBody}</Text>
          </View>
        </View>
        <View style={styles.autoMeta}>
          <MetaChip
            label="WATCHER"
            value={status?.watcherRunning ? 'ON' : 'OFF'}
            ok={Boolean(status?.watcherRunning)}
          />
          <MetaChip
            label="RECENT APPS"
            value={`${recentCount}`}
            ok={recentCount > 0}
          />
          <MetaChip
            label="LICENCE"
            value={
              license?.unlocked
                ? license.debugBypass
                  ? 'DEV'
                  : 'ACTIVE'
                : 'LOCKED'
            }
            ok={Boolean(license?.unlocked)}
          />
        </View>
        {staleWatcher ? (
          <Pressable
            onPress={onOpenResilience}
            accessibilityRole="button"
            style={styles.staleBanner}>
            <View style={styles.staleDot} />
            <Text style={styles.staleText}>
              Watcher has not ticked recently. A battery manager may have
              frozen it.
            </Text>
            <Text style={styles.staleAction}>FIX</Text>
          </Pressable>
        ) : null}
      </Panel>

      <Panel title="How apps are governed" right="AUTOMATIC">
        <Rule
          number="01"
          title="Recent apps open freely"
          body={`Apps opened or allowed in the last ${RECENT_WINDOW_MINUTES} minutes are treated as in use. Opening one again refreshes its window.`}
        />
        <Rule
          number="02"
          title="Unused apps ask first"
          body="Any other launch shows an Allow / Keep optimised window. Allow opens it for 30 minutes; Keep optimised sends it Home."
        />
        <Rule
          number="03"
          title="Unused apps are trimmed"
          body="When power control trims background processes, only recent apps and always-allowed system apps are kept."
        />
        <Rule
          number="04"
          title="Essentials never block"
          body="Calls, messages, the keyboard, Settings, the launcher and system dialogs always work."
          last
        />
      </Panel>

      <View style={styles.startBlock}>
        <PrimaryButton
          label={starting ? 'Starting…' : 'Start Power Mode now'}
          onPress={onStart}
          disabled={!canStart}
          loading={starting}
        />
        {!permissions?.accessibility ? (
          <Text style={[styles.startHint, styles.startHintWarn]}>
            Turn on the app blocker in guided setup before starting.
          </Text>
        ) : !license?.unlocked ? (
          <Text style={[styles.startHint, styles.startHintWarn]}>
            Unlock QuickRecharge with a one-time purchase before starting.
          </Text>
        ) : status?.autoStartSuppressed ? (
          <Text style={[styles.startHint, styles.startHintWarn]}>
            Auto-start is paused below {AUTO_START_LEVEL}%. Charge above{' '}
            {AUTO_START_LEVEL}% or start manually now.
          </Text>
        ) : !allAccess ? (
          <Text style={[styles.startHint, styles.startHintWarn]}>
            Limited mode: {joinTitles(missing).toLowerCase()}{' '}
            {missing.length === 1 ? 'is' : 'are'} off.
          </Text>
        ) : (
          <Text style={styles.startHint}>
            Auto-starts at {AUTO_START_LEVEL}%. Manual start is available
            anytime.
          </Text>
        )}
      </View>

      <View style={styles.footer}>
        <Text style={styles.honest}>
          No app can promise ten hours. QuickRecharge makes the battery last
          measurably longer and steers toward the target.
        </Text>
        <View style={styles.footerLinks}>
          <Pressable onPress={onOpenResilience} accessibilityRole="button">
            <Text style={styles.link}>Keep alive →</Text>
          </Pressable>
          <Pressable onPress={onOpenPrivacy} accessibilityRole="button">
            <Text style={styles.link}>Privacy →</Text>
          </Pressable>
          <Pressable onPress={onDiagnostics} accessibilityRole="button">
            <Text style={styles.link}>Diagnostics →</Text>
          </Pressable>
          <Pressable onPress={onOpenPaywall} accessibilityRole="button">
            <Text style={styles.link}>Licence →</Text>
          </Pressable>
        </View>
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

function MetaChip({
  label,
  value,
  ok,
}: {
  label: string;
  value: string;
  ok: boolean;
}) {
  return (
    <View style={styles.metaChip}>
      <Text style={styles.metaChipLabel}>{label}</Text>
      <Text style={[styles.metaChipValue, {color: ok ? colors.lime : colors.orange}]}>
        {value}
      </Text>
    </View>
  );
}

function Rule({
  number,
  title,
  body,
  last,
}: {
  number: string;
  title: string;
  body: string;
  last?: boolean;
}) {
  return (
    <View style={[styles.rule, last && styles.ruleLast]}>
      <Text style={styles.ruleNumber}>{number}</Text>
      <View style={styles.ruleText}>
        <Text style={styles.ruleTitle}>{title}</Text>
        <Text style={styles.ruleBody}>{body}</Text>
      </View>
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
    maxWidth: 350,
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
  autoTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  autoValue: {
    fontFamily: mono,
    fontSize: 38,
    lineHeight: 42,
    fontWeight: '700',
    letterSpacing: -1.8,
    color: colors.lime,
    marginRight: 14,
  },
  autoText: {
    flex: 1,
  },
  autoTitle: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '700',
    color: colors.text,
  },
  autoBody: {
    fontSize: 11.5,
    lineHeight: 17,
    color: colors.muted,
    marginTop: 2,
  },
  autoMeta: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: colors.line,
    marginTop: 14,
    paddingTop: 12,
  },
  metaChip: {
    flex: 1,
  },
  metaChipLabel: {
    ...type.micro,
    fontSize: 8,
    color: colors.faint,
  },
  metaChipValue: {
    fontFamily: mono,
    fontSize: 14,
    fontWeight: '700',
    marginTop: 3,
    letterSpacing: 0.4,
  },
  rule: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingBottom: 12,
    marginBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  ruleLast: {
    paddingBottom: 0,
    marginBottom: 0,
    borderBottomWidth: 0,
  },
  ruleNumber: {
    fontFamily: mono,
    fontSize: 10,
    color: colors.lime,
    width: 28,
    marginTop: 2,
    letterSpacing: 0.8,
  },
  ruleText: {
    flex: 1,
  },
  ruleTitle: {
    fontSize: 13.5,
    lineHeight: 18,
    fontWeight: '700',
    color: colors.text,
  },
  ruleBody: {
    fontSize: 11.5,
    lineHeight: 17,
    color: colors.muted,
    marginTop: 2,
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
  footerLinks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 18,
    rowGap: 12,
    marginTop: 16,
    paddingHorizontal: 10,
  },
  staleBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    gap: 8,
  },
  staleDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.orange,
  },
  staleText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 15,
    color: colors.orange,
  },
  staleAction: {
    fontFamily: mono,
    fontSize: 10,
    fontWeight: '700',
    color: colors.orange,
    letterSpacing: 0.8,
  },
  link: {
    fontFamily: mono,
    fontSize: 11,
    letterSpacing: 1,
    color: colors.lime,
    textTransform: 'uppercase',
  },
});
