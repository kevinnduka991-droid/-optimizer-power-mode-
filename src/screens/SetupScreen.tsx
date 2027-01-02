import React from 'react';
import {Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {DotMatrix} from '../components/DotMatrix';
import {Header, Pill} from '../components/Header';
import {Panel} from '../components/Panel';
import {PrimaryButton} from '../components/PrimaryButton';
import {
  ADVERTISE_URL,
  AUTO_START_LEVEL,
  BLOCKER_PAUSE_MINUTES,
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
  onSetStrictMode: (enabled: boolean) => void;
  onPauseBlocker: (minutes: number) => void;
  onOpenBatterySaver: () => void;
}

const DOT_COUNT = 30;
const DOT_MINUTES = Math.max(1, Math.ceil(TARGET_MINUTES / DOT_COUNT));
const TARGET_LABEL = formatDuration(TARGET_MINUTES).replace(' 00m', '');

/** Safe mode needs only these three permissions; accessibility is optional. */
const PERMISSIONS = [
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
  onSetStrictMode,
  onPauseBlocker,
  onOpenBatterySaver,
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
  const strictEnabled = Boolean(status?.strictModeEnabled);
  const strictActive = Boolean(status?.strictBlockingActive);
  const accessibilityOn = Boolean(permissions?.accessibility);
  const blockerPaused = Boolean(status?.blockerPaused);
  const batterySaverOn = Boolean(status?.batterySaverOn);
  const canStart = Boolean(license?.unlocked) && !starting;

  const confirmStrictOn = () => {
    Alert.alert(
      'Turn on strict app blocking?',
      `Strict mode uses Android accessibility to watch app launches. While Power Mode is on, apps not used in the last ${RECENT_WINDOW_MINUTES} minutes show an Allow / Keep optimised prompt, and Keep optimised sends the app Home. It never reads screen content or keystrokes, but prompts can interrupt app switching and some app stores restrict accessibility apps. You can pause prompts for ${BLOCKER_PAUSE_MINUTES} minutes or turn strict mode off anytime.`,
      [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Turn on',
          style: 'destructive',
          onPress: () => onSetStrictMode(true),
        },
      ],
    );
  };

  const strictLabel = strictActive
    ? blockerPaused
      ? 'PAUSED'
      : 'ACTIVE'
    : strictEnabled
      ? 'NEEDS ACCESSIBILITY'
      : 'OFF · SAFE DEFAULT';

  const batteryLevel = status?.batteryLevel ?? 100;
  const autoStartTitle = status?.watcherPaused
    ? 'Watcher paused'
    : status?.autoStartSuppressed
      ? 'Auto-start paused'
      : status?.charging && batteryLevel <= AUTO_START_LEVEL
        ? 'Charging — waiting'
        : status?.watcherRunning
          ? batteryLevel < AUTO_START_LEVEL
            ? `Waiting for ${AUTO_START_LEVEL}%`
            : `Armed for ${AUTO_START_LEVEL}%`
          : 'Starting watcher…';
  const autoStartBody = status?.watcherPaused
    ? `Your data was deleted. Start Power Mode manually or open Keep alive to restart the ${AUTO_START_LEVEL}% watcher.`
    : status?.autoStartSuppressed
      ? `You ended Power Mode at or below ${AUTO_START_LEVEL}%. Charge above ${AUTO_START_LEVEL}% to re-arm auto-start, or start manually.`
      : status?.charging
        ? batteryLevel < AUTO_START_LEVEL
          ? `Charging at ${batteryLevel}%. Auto-start needs exactly ${AUTO_START_LEVEL}% unplugged — it will not start below ${AUTO_START_LEVEL}%.`
          : batteryLevel === AUTO_START_LEVEL
            ? `Charging at ${AUTO_START_LEVEL}%. Unplug to start Power Mode, or charge above ${AUTO_START_LEVEL}% and drop back to ${AUTO_START_LEVEL}%.`
            : `Auto-start waits until the charger is unplugged. Above ${AUTO_START_LEVEL}% it stays armed for the drop to ${AUTO_START_LEVEL}%.`
        : batteryLevel < AUTO_START_LEVEL
          ? `Battery is ${batteryLevel}%. Auto-start waits for exactly ${AUTO_START_LEVEL}% — it never starts below ${AUTO_START_LEVEL}%. Charge to ${AUTO_START_LEVEL}% or start manually.`
          : `Power Mode starts itself when the battery reaches ${AUTO_START_LEVEL}% — never above. The ongoing notification keeps the watcher alive in safe or strict mode.`;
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
          Power Mode starts on its own at {AUTO_START_LEVEL}%. Safe mode lowers
          brightness, shortens timeout and trims unused cached apps without
          accessibility. Strict app prompting is optional — apps unused for{' '}
          {RECENT_WINDOW_MINUTES} minutes ask first when you turn it on.
        </Text>
      </View>

      <Panel
        title="Core setup"
        right={`${done} / ${PERMISSIONS.length} ON`}
        accent={allAccess ? colors.lime : colors.orange}>
        {allAccess ? (
          <View style={styles.accessReady}>
            <View style={styles.accessCheck}>
              <Text style={styles.accessCheckText}>✓</Text>
            </View>
            <View style={styles.accessText}>
              <Text style={styles.accessTitle}>
                {strictActive
                  ? 'Strict mode is ready'
                  : strictEnabled
                    ? 'Core setup ready · strict needs accessibility'
                    : 'Safe mode is ready'}
              </Text>
              <Text style={styles.accessDetail}>
                {strictEnabled && !accessibilityOn
                  ? 'Screen control, background auto-start and notifications are ready. Turn on accessibility to finish strict mode, or turn strict mode off to stay in safe mode.'
                  : 'Screen control, background auto-start and notifications are ready. Accessibility is not required for safe mode.'}
              </Text>
            </View>
          </View>
        ) : (
          <View>
            <Text style={styles.accessTitle}>
              {done === 0
                ? 'Core permissions are off.'
                : 'Some access is still off.'}
            </Text>
            <Text style={styles.accessDetail}>
              {done === 0
                ? 'Power Mode can still start, but it needs core access to dim the screen, auto-start at 30% and keep running.'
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

      <Panel
        title="Strict app blocking"
        right={strictLabel}
        accent={strictActive ? colors.orange : colors.lime}>
        <Text style={styles.modeBody}>
          {strictActive
            ? `Strict mode is active${blockerPaused ? ' with prompts paused' : ''}. Apps opened or allowed in the last ${RECENT_WINDOW_MINUTES} minutes open freely; unused apps ask Allow / Keep optimised.`
            : strictEnabled && !accessibilityOn
              ? 'Strict mode is saved but Android accessibility is off, so app launches are not prompted yet. Turn it on to finish strict setup, or turn strict mode off.'
              : `Safe mode is the default and never interrupts app launches. Turn on strict mode only if you want the accessibility Allow / Keep prompt for apps unused for ${RECENT_WINDOW_MINUTES} minutes.`}
        </Text>
        {strictActive ? (
          <View style={styles.modeActions}>
            <PrimaryButton
              label={blockerPaused ? 'Resume prompts' : `Pause prompts ${BLOCKER_PAUSE_MINUTES}m`}
              variant="dark"
              small
              onPress={() => onPauseBlocker(blockerPaused ? 0 : BLOCKER_PAUSE_MINUTES)}
              style={{flex: 1}}
            />
            <PrimaryButton
              label="Turn off strict mode"
              variant="ghost"
              small
              onPress={() => onSetStrictMode(false)}
              style={{flex: 1}}
            />
          </View>
        ) : strictEnabled ? (
          <View style={styles.modeActions}>
            <PrimaryButton
              label="Finish strict setup"
              variant="orange"
              small
              onPress={onOpenGuide}
              style={{flex: 1}}
            />
            <PrimaryButton
              label="Turn off strict mode"
              variant="dark"
              small
              onPress={() => onSetStrictMode(false)}
              style={{flex: 1}}
            />
          </View>
        ) : (
          <View style={styles.modeActions}>
            <PrimaryButton
              label="Turn on strict mode…"
              variant="dark"
              small
              onPress={confirmStrictOn}
              style={{flex: 1}}
            />
          </View>
        )}
        {strictActive ? (
          <Text style={styles.modeNote}>
            Pause prompts for {BLOCKER_PAUSE_MINUTES} minutes from the session
            notification or the Quick Settings tile too.
          </Text>
        ) : (
          <Text style={styles.modeNote}>
            Strict mode can interrupt app switching and some app stores restrict
            accessibility apps. It never reads screen content or keystrokes.
          </Text>
        )}
      </Panel>

      <Panel
        title="System Battery Saver"
        right={batterySaverOn ? 'ON' : 'OFF'}
        accent={batterySaverOn ? colors.lime : colors.orange}>
        <Text style={styles.modeBody}>
          Android does not let a normal app switch system Battery Saver silently.
          QuickRecharge shows its state; open the system toggle and turn it on
          yourself for extra savings during a long outage, then off again when
          charging is easy.
        </Text>
        <View style={styles.modeActions}>
          <PrimaryButton
            label="Open Battery Saver settings"
            variant="dark"
            small
            onPress={onOpenBatterySaver}
            style={{flex: 1}}
          />
        </View>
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
              license?.debugBypass
                ? 'DEV'
                : license?.entitlementValid
                  ? 'LICENSED'
                  : license?.trialActive
                    ? `${license.trialDaysLeft}D TRIAL`
                    : license?.trialExpired
                      ? 'EXPIRED'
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

      <Panel
        title="How apps are governed"
        right={strictActive ? 'STRICT' : 'SAFE MODE'}>
        {strictActive ? (
          <View>
            <Rule
              number="01"
              title="Recent apps open freely"
              body={`Apps opened or allowed in the last ${RECENT_WINDOW_MINUTES} minutes are treated as in use. Opening one again refreshes its window.`}
            />
            <Rule
              number="02"
              title="Unused apps ask first"
              body={`Any other launch shows an Allow / Keep optimised window. Allow opens it for ${RECENT_WINDOW_MINUTES} minutes; Keep optimised sends it Home.${blockerPaused ? ' Prompts are currently paused.' : ''}`}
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
          </View>
        ) : (
          <View>
            <Rule
              number="01"
              title="Apps open freely"
              body="Safe mode never intercepts launches. If Android accessibility is off, recent-use timestamps are not collected; cloud telemetry keeps counts only."
            />
            <Rule
              number="02"
              title="Strict prompting is optional"
              body={`If you turn on strict mode and grant accessibility, apps unused for ${RECENT_WINDOW_MINUTES} minutes show an Allow / Keep optimised prompt until paused or turned off.`}
            />
            <Rule
              number="03"
              title="Unused apps are trimmed"
              body="When power control trims background processes, only recent apps and always-allowed system apps are kept."
            />
            <Rule
              number="04"
              title="Calls and system UI always work"
              body="No app launch is blocked in safe mode. Calls, messages, the keyboard, Settings, the launcher and system dialogs always work."
              last
            />
          </View>
        )}
      </Panel>

      <View style={styles.startBlock}>
        <PrimaryButton
          label={starting ? 'Starting…' : 'Start Power Mode now'}
          onPress={onStart}
          disabled={!canStart}
          loading={starting}
        />
        {!license?.unlocked ? (
          <Text style={[styles.startHint, styles.startHintWarn]}>
            {license?.trialExpired
              ? 'Your 30-day free trial has ended. Buy once to keep using Power Mode.'
              : 'Checking trial and licence status…'}
          </Text>
        ) : status?.autoStartSuppressed ? (
          <Text style={[styles.startHint, styles.startHintWarn]}>
            Auto-start is paused below {AUTO_START_LEVEL}%. Charge above{' '}
            {AUTO_START_LEVEL}% or start manually now.
          </Text>
        ) : !allAccess ? (
          <Text style={[styles.startHint, styles.startHintWarn]}>
            Limited mode: {joinTitles(missing).toLowerCase()}{' '}
            {missing.length === 1 ? 'is' : 'are'} off. Accessibility is not
            required for safe mode.
          </Text>
        ) : (
          <Text style={styles.startHint}>
            Auto-starts at {AUTO_START_LEVEL}%. Manual start is available
            anytime in {strictActive ? 'strict' : 'safe'} mode.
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
            <Text style={styles.link}>Trial &amp; licence →</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              // The contact details live on the website, so they can change
              // without an app update.
              Linking.openURL(ADVERTISE_URL).catch(() => undefined);
            }}
            accessibilityRole="link">
            <Text style={styles.link}>Advertise with us →</Text>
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
  modeBody: {
    ...type.small,
    fontSize: 12,
    lineHeight: 18,
    color: colors.textSoft,
  },
  modeActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },
  modeNote: {
    ...type.small,
    fontSize: 10.5,
    lineHeight: 15,
    color: colors.muted,
    marginTop: 10,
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
