import React, {useEffect, useRef, useState} from 'react';
import {
  Alert,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {Header, Pill} from '../components/Header';
import {PrimaryButton} from '../components/PrimaryButton';
import {
  AUTO_START_LEVEL,
  BLOCKER_PAUSE_MINUTES,
  RECENT_WINDOW_MINUTES,
} from '../config';
import {colors, mono, radius, type} from '../theme';
import type {OptimizerStatus, PermissionKind} from '../types';

interface Props {
  status: OptimizerStatus | null;
  onPermission: (kind: PermissionKind) => void;
  onOpenAppInfo: () => void;
  onOpenNotificationSettings: () => void;
  onContinue: () => void;
  onSkipLimited: () => void;
  onDiagnostics: () => void;
  onOpenPrivacy: () => void;
  onOpenResilience: () => void;
  onSetStrictMode: (enabled: boolean) => void;
  onOpenBatterySaver: () => void;
}

interface Step {
  key: PermissionKind;
  field: keyof OptimizerStatus['permissions'];
  label: string;
  short: string;
  detail: string;
  instructions: string[];
  action: string;
}

const STEPS: Step[] = [
  {
    key: 'writeSettings',
    field: 'writeSettings',
    label: 'Allow screen control',
    short: 'Lets Power Mode dim the screen and shorten timeout.',
    detail:
      'Power Mode lowers brightness and timeout while it runs to stretch battery life. It never sets them brighter or longer than your own values, and restores them when the session ends.',
    instructions: [
      'Turn on “Allow permission” for QuickRecharge',
      'Tap Back to return to QuickRecharge',
    ],
    action: 'Open screen control settings',
  },
  {
    key: 'battery',
    field: 'batteryOptimizationIgnored',
    label: 'Keep the session alive',
    short: 'Stops Android from killing the 30% watcher in the background.',
    detail:
      'Some phones aggressively close background apps when the screen is off. Unrestricted battery keeps the 30% watcher, session clock and power control running in safe mode or strict mode.',
    instructions: [
      'Tap “Allow” when Android asks to let QuickRecharge run unrestricted',
    ],
    action: 'Allow background running',
  },
  {
    key: 'notifications',
    field: 'notifications',
    label: 'Show status and auto-start',
    short: 'Quiet ongoing notification for the 30% watcher and sessions.',
    detail:
      'Android requires a visible notification for a foreground service. QuickRecharge keeps a quiet notification for the automatic 30% watcher and any active session. It shows battery level, time remaining and counts only — never app names.',
    instructions: [
      'Tap “Allow” when Android asks to send notifications',
      'A quiet ongoing notification appears while the 30% watcher or a session is running',
    ],
    action: 'Allow notifications',
  },
];

function permissionOn(
  status: OptimizerStatus | null,
  field: keyof OptimizerStatus['permissions'],
): boolean {
  return Boolean(status?.permissions[field]);
}

export function SetupGuide({
  status,
  onPermission,
  onOpenAppInfo,
  onOpenNotificationSettings,
  onContinue,
  onSkipLimited,
  onDiagnostics,
  onOpenPrivacy,
  onOpenResilience,
  onSetStrictMode,
  onOpenBatterySaver,
}: Props) {
  const doneCount = STEPS.filter(step => permissionOn(status, step.field)).length;
  const allDone = doneCount === STEPS.length;
  const currentIndex = STEPS.findIndex(step => !permissionOn(status, step.field));
  const accessibilityOn = permissionOn(status, 'accessibility');
  const strictEnabled = Boolean(status?.strictModeEnabled);
  const strictActive = Boolean(status?.strictBlockingActive);
  const batterySaverOn = Boolean(status?.batterySaverOn);

  const confirmStrictOn = () => {
    Alert.alert(
      'Turn on strict app blocking?',
      'Strict mode uses Android accessibility to watch app launches. While Power Mode is on, apps not used in the last 30 minutes show an Allow / Keep optimised prompt, and Keep optimised sends the app Home. It never reads screen content or keystrokes, but prompts can interrupt app switching and some app stores restrict accessibility apps. You can pause prompts for 30 minutes or turn strict mode off anytime.',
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

  const [attempted, setAttempted] = useState<PermissionKind | null>(null);
  const [returned, setReturned] = useState<PermissionKind | null>(null);
  const attemptedRef = useRef<PermissionKind | null>(null);
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    attemptedRef.current = attempted;
  }, [attempted]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', next => {
      if (next !== 'active') {
        return;
      }
      const key = attemptedRef.current;
      if (!key) {
        return;
      }
      if (hintTimerRef.current) {
        clearTimeout(hintTimerRef.current);
      }
      hintTimerRef.current = setTimeout(() => setReturned(key), 900);
    });
    return () => {
      subscription.remove();
      if (hintTimerRef.current) {
        clearTimeout(hintTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!attempted) {
      return;
    }
    const step = STEPS.find(item => item.key === attempted);
    if (step && permissionOn(status, step.field)) {
      setAttempted(null);
      setReturned(null);
    }
  }, [attempted, status]);

  const runStep = (step: Step) => {
    setAttempted(step.key);
    setReturned(null);
    void onPermission(step.key);
  };

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}>
      <Header
        eyebrow="QuickRecharge / Setup"
        title="Power Mode"
        right={
          <Pill
            label={
              allDone
                ? strictActive
                  ? 'Strict ON'
                  : 'Safe mode'
                : `${doneCount} / ${STEPS.length} ON`
            }
            color={allDone ? colors.lime : colors.orange}
          />
        }
      />

      <View style={styles.intro}>
        <Text style={[styles.kicker, allDone && {color: colors.lime}]}>
          {allDone
            ? strictActive
              ? 'SAFE MODE + STRICT BLOCKING'
              : 'SAFE MODE READY'
            : 'FINISH THE CORE SETUP'}
        </Text>
        <Text style={styles.headline}>
          {allDone
            ? strictActive
              ? 'Strict blocking is active.'
              : 'Safe mode is ready.'
            : doneCount === 0
              ? 'Three quick permissions.\nSafe mode needs no accessibility.'
              : doneCount === STEPS.length - 1
                ? 'One step left.\nAlmost ready.'
                : 'Keep going.\nSetup takes a minute.'}
        </Text>
        <Text style={styles.lead}>
          {allDone
            ? strictActive
              ? `Power Mode starts at ${AUTO_START_LEVEL}% and asks before unused apps open. Pause prompts for ${BLOCKER_PAUSE_MINUTES} minutes anytime from the session notification, Quick Settings tile or Active screen.`
              : `Power Mode starts at ${AUTO_START_LEVEL}%, manages screen brightness/timeout and trims unused cached apps — no accessibility required. Strict app blocking is optional below.`
            : `Step ${Math.max(1, currentIndex + 1)} of ${STEPS.length}. Enable each core item below so Power Mode can do its job in safe mode. Android will show its own confirmation for each one. Accessibility is not required.`}
        </Text>
      </View>

      <View style={styles.progressBlock}>
        <View style={styles.progressRow}>
          {STEPS.map((step, index) => {
            const done = permissionOn(status, step.field);
            const active = index === currentIndex;
            return (
              <View
                key={step.key}
                style={[
                  styles.progressSegment,
                  done && styles.progressDone,
                  active && styles.progressActive,
                ]}
              />
            );
          })}
        </View>
        <Text style={styles.progressLabel}>
          {allDone
            ? `${STEPS.length} OF ${STEPS.length} ENABLED`
            : `${doneCount} OF ${STEPS.length} ENABLED`}
        </Text>
      </View>

      <View style={styles.stepList}>
        {STEPS.map((step, index) => {
          const done = permissionOn(status, step.field);
          const active = index === currentIndex;
          return (
            <StepCard
              key={step.key}
              step={step}
              index={index}
              done={done}
              active={active}
              stillOff={
                active && returned === step.key && !permissionOn(status, step.field)
              }
              onRun={() => runStep(step)}
              secondaryLabel={
                step.key === 'notifications'
                  ? 'No prompt? Open notification settings'
                  : undefined
              }
              onSecondary={
                step.key === 'notifications'
                  ? onOpenNotificationSettings
                  : undefined
              }
            />
          );
        })}
      </View>

      <View style={styles.advancedCard}>
        <View style={styles.advancedTop}>
          <View style={{flex: 1}}>
            <Text style={styles.advancedEyebrow}>ADVANCED · OPTIONAL</Text>
            <Text style={styles.advancedTitle}>Strict app blocking</Text>
          </View>
          <Text
            style={[
              styles.advancedState,
              {color: strictActive ? colors.orange : colors.lime},
            ]}>
            {strictActive
              ? 'ACTIVE'
              : strictEnabled
                ? 'NEEDS ACCESSIBILITY'
                : 'OFF · SAFE DEFAULT'}
          </Text>
        </View>
        <Text style={styles.advancedBody}>
          Safe mode leaves app launches alone. Turn on strict mode only if you
          want QuickRecharge to watch app launches through Android accessibility
          and ask before opening apps unused for {RECENT_WINDOW_MINUTES} minutes.
          It never reads screen content or keystrokes, but prompts can interrupt
          app switching and app stores restrict accessibility use.
        </Text>
        {strictEnabled ? (
          <View>
            {!accessibilityOn ? (
              <View style={styles.advancedWarn}>
                <Text style={styles.advancedWarnText}>
                  Strict mode is saved, but Android accessibility is off, so app
                  launches are not prompted yet. Turn on the “QuickRecharge app blocker”
                  below.
                </Text>
                <PrimaryButton
                  label="Open accessibility settings"
                  variant="orange"
                  small
                  onPress={() => onPermission('accessibility')}
                  style={{marginTop: 12}}
                />
                <Pressable
                  onPress={onOpenAppInfo}
                  accessibilityRole="button"
                  style={({pressed}) => [styles.secondaryButton, pressed && styles.pressed]}>
                  <Text style={styles.secondaryButtonText}>Open App info →</Text>
                </Pressable>
                <Text style={styles.restrictedHint}>
                  If Android shows “Restricted setting”, open App info, tap the
                  three dots and choose “Allow restricted settings”, then come
                  back.
                </Text>
              </View>
            ) : (
              <View style={styles.advancedOn}>
                <Text style={styles.advancedOnText}>
                  Strict blocking is active. Apps not used in the last{' '}
                  {RECENT_WINDOW_MINUTES} minutes ask before opening. Pause
                  prompts for {BLOCKER_PAUSE_MINUTES} minutes from the session
                  notification, the Quick Settings tile or the Active screen.
                </Text>
                <Pressable
                  onPress={() => onSetStrictMode(false)}
                  accessibilityRole="button"
                  style={({pressed}) => [styles.secondaryButton, pressed && styles.pressed]}>
                  <Text style={[styles.secondaryButtonText, {color: colors.orange}]}>
                    Turn off strict mode →
                  </Text>
                </Pressable>
              </View>
            )}
          </View>
        ) : (
          <View>
            <PrimaryButton
              label="Turn on strict mode…"
              variant="dark"
              small
              onPress={confirmStrictOn}
              style={{marginTop: 14}}
            />
            <Text style={styles.advancedNote}>
              {accessibilityOn
                ? 'Android accessibility is already on for QuickRecharge. Enabling strict mode activates prompts immediately when Power Mode runs.'
                : 'Not needed for safe mode. You can leave this off.'}
            </Text>
          </View>
        )}
      </View>

      <View style={styles.advancedCard}>
        <View style={styles.advancedTop}>
          <View style={{flex: 1}}>
            <Text style={styles.advancedEyebrow}>EXTRA SAVINGS · SYSTEM</Text>
            <Text style={styles.advancedTitle}>Android Battery Saver</Text>
          </View>
          <Text
            style={[
              styles.advancedState,
              {color: batterySaverOn ? colors.lime : colors.muted},
            ]}>
            {batterySaverOn ? 'ON' : 'OFF'}
          </Text>
        </View>
        <Text style={styles.advancedBody}>
          Android does not let a normal app switch system Battery Saver on or
          off silently. If you want extra savings during a long outage, open the
          system toggle and turn it on yourself; turn it off again when charging
          is easy.
        </Text>
        <PrimaryButton
          label="Open Battery Saver settings"
          variant="dark"
          small
          onPress={onOpenBatterySaver}
          style={{marginTop: 14}}
        />
      </View>

      {allDone ? (
        <View style={styles.readyCard}>
          <Text style={styles.readyEyebrow}>
            {strictActive ? 'READY · STRICT' : 'READY · SAFE MODE'}
          </Text>
          <Text style={styles.readyTitle}>
            {strictActive ? 'Strict blocking is ready' : 'Safe mode is ready'}
          </Text>
          <Text style={styles.readyBody}>
            {strictActive
              ? `Power Mode starts on its own at ${AUTO_START_LEVEL}% and manages screen and background apps. Apps opened or allowed in the last ${RECENT_WINDOW_MINUTES} minutes open freely; unused apps ask first. Calls, messages, keyboard, Settings and the home screen always work.`
              : `Power Mode starts on its own at ${AUTO_START_LEVEL}%, lowers brightness and timeout while it runs to stretch battery life, and trims unused cached apps. Calls, messages, keyboard, Settings and the home screen always work. No accessibility service is required.`}
          </Text>
          <PrimaryButton
            label="Open Power Mode dashboard"
            onPress={onContinue}
            style={{marginTop: 16}}
          />
        </View>
      ) : null}

      {!allDone ? (
        <View style={styles.limitedBlock}>
          <Text style={styles.limitedNote}>
            Not now? You can finish the remaining steps later from the dashboard.
            Power Mode runs in limited mode until you do.
          </Text>
          <Pressable
            onPress={onSkipLimited}
            accessibilityRole="button"
            accessibilityLabel="Continue with limited access"
            style={({pressed}) => [styles.limitedButton, pressed && styles.pressed]}>
            <Text style={styles.limitedButtonText}>
              Continue with limited access →
            </Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.footer}>
        <Text style={styles.privacy}>
          QuickRecharge never reads screen content and never records app names in
          diagnostics or cloud sync. Accessibility is only used if you turn on
          optional strict mode.
        </Text>
        <View style={styles.footerLinks}>
          <Pressable onPress={onDiagnostics} accessibilityRole="button">
            <Text style={styles.link}>Diagnostics →</Text>
          </Pressable>
          <Pressable onPress={onOpenResilience} accessibilityRole="button">
            <Text style={styles.link}>Keep alive →</Text>
          </Pressable>
          <Pressable onPress={onOpenPrivacy} accessibilityRole="button">
            <Text style={styles.link}>Privacy →</Text>
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}

function StepCard({
  step,
  index,
  done,
  active,
  stillOff,
  onRun,
  secondaryLabel,
  onSecondary,
}: {
  step: Step;
  index: number;
  done: boolean;
  active: boolean;
  stillOff: boolean;
  onRun: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
}) {
  if (done) {
    return (
      <View style={[styles.stepCard, styles.stepDone]}>
        <View style={[styles.stepNumber, styles.stepNumberDone]}>
          <Text style={styles.stepCheck}>✓</Text>
        </View>
        <View style={styles.stepDoneText}>
          <Text style={styles.stepDoneTitle}>{step.label}</Text>
          <Text style={styles.stepDoneShort}>Enabled</Text>
        </View>
        <Text style={styles.onLabel}>ON</Text>
      </View>
    );
  }

  if (!active) {
    return (
      <View style={styles.stepCard}>
        <View style={styles.stepNumber}>
          <Text style={styles.stepNumberText}>
            {String(index + 1).padStart(2, '0')}
          </Text>
        </View>
        <View style={styles.stepDoneText}>
          <Text style={styles.stepLockedTitle}>{step.label}</Text>
          <Text style={styles.stepDoneShort}>{step.short}</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.currentCard}>
      <View style={styles.currentTop}>
        <View style={[styles.stepNumber, styles.stepNumberActive]}>
          <Text style={styles.stepNumberActiveText}>
            {String(index + 1).padStart(2, '0')}
          </Text>
        </View>
        <View style={styles.currentTitleBlock}>
          <Text style={styles.currentEyebrow}>CURRENT STEP</Text>
          <Text style={styles.currentTitle}>{step.label}</Text>
        </View>
      </View>

      <Text style={styles.currentDetail}>{step.detail}</Text>

      <View style={styles.howBox}>
        <Text style={styles.howLabel}>WHAT HAPPENS NEXT</Text>
        {step.instructions.map((line, lineIndex) => (
          <View key={line} style={styles.howRow}>
            <View style={styles.howDot}>
              <Text style={styles.howDotText}>{lineIndex + 1}</Text>
            </View>
            <Text style={styles.howText}>{line}</Text>
          </View>
        ))}
      </View>

      {stillOff ? (
        <View style={styles.stillOff}>
          <View style={styles.stillOffDot} />
          <Text style={styles.stillOffText}>
            Still off. Finish the step in the Android screen, or try again below.
          </Text>
        </View>
      ) : null}

      <PrimaryButton
        label={step.action}
        onPress={onRun}
        style={{marginTop: 16}}
      />
      {secondaryLabel && onSecondary ? (
        <Pressable
          onPress={onSecondary}
          accessibilityRole="button"
          style={({pressed}) => [styles.secondaryButton, pressed && styles.pressed]}>
          <Text style={styles.secondaryButtonText}>{secondaryLabel} →</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingBottom: 46,
  },
  intro: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 18,
  },
  kicker: {
    ...type.micro,
    color: colors.orange,
    marginBottom: 10,
  },
  headline: {
    ...type.h1,
    fontSize: 31,
    lineHeight: 35,
    letterSpacing: -1,
  },
  lead: {
    ...type.body,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 12,
    maxWidth: 350,
  },
  progressBlock: {
    paddingHorizontal: 20,
    marginBottom: 16,
  },
  progressRow: {
    flexDirection: 'row',
    marginHorizontal: -3,
  },
  progressSegment: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    marginHorizontal: 3,
    backgroundColor: colors.line,
  },
  progressDone: {
    backgroundColor: colors.lime,
  },
  progressActive: {
    backgroundColor: colors.orange,
  },
  progressLabel: {
    ...type.micro,
    fontSize: 9,
    color: colors.muted,
    marginTop: 8,
  },
  stepList: {
    paddingHorizontal: 20,
  },
  stepCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 10,
  },
  stepDone: {
    borderColor: `${colors.lime}44`,
  },
  stepNumber: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1,
    borderColor: colors.lineBright,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  stepNumberText: {
    fontFamily: mono,
    fontSize: 10,
    color: colors.muted,
  },
  stepNumberDone: {
    backgroundColor: colors.lime,
    borderColor: colors.lime,
  },
  stepNumberActive: {
    backgroundColor: colors.lime,
    borderColor: colors.lime,
  },
  stepNumberActiveText: {
    fontFamily: mono,
    fontSize: 10,
    fontWeight: '800',
    color: colors.bg,
  },
  stepCheck: {
    color: colors.bg,
    fontSize: 14,
    fontWeight: '900',
    marginTop: -1,
  },
  stepDoneText: {
    flex: 1,
    paddingRight: 10,
  },
  stepDoneTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.text,
  },
  stepLockedTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.muted,
  },
  stepDoneShort: {
    fontSize: 11.5,
    lineHeight: 16,
    color: colors.muted,
    marginTop: 2,
  },
  onLabel: {
    fontFamily: mono,
    fontSize: 10,
    fontWeight: '700',
    color: colors.lime,
    letterSpacing: 0.8,
  },
  currentCard: {
    borderWidth: 1,
    borderColor: colors.lime,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    padding: 18,
    marginBottom: 12,
  },
  currentTop: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  currentTitleBlock: {
    flex: 1,
  },
  currentEyebrow: {
    ...type.micro,
    fontSize: 9,
    color: colors.lime,
    marginBottom: 3,
  },
  currentTitle: {
    fontSize: 19,
    lineHeight: 23,
    fontWeight: '800',
    letterSpacing: -0.3,
    color: colors.text,
  },
  currentDetail: {
    fontSize: 13.5,
    lineHeight: 20,
    color: colors.textSoft,
    marginTop: 14,
  },
  howBox: {
    marginTop: 14,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 13,
    paddingVertical: 12,
  },
  howLabel: {
    ...type.micro,
    fontSize: 9,
    color: colors.faint,
    marginBottom: 8,
  },
  howRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 5,
  },
  howDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: `${colors.lime}22`,
    borderWidth: 1,
    borderColor: `${colors.lime}66`,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 9,
    marginTop: 1,
  },
  howDotText: {
    fontFamily: mono,
    fontSize: 9,
    fontWeight: '800',
    color: colors.lime,
  },
  howText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 19,
    color: colors.textSoft,
  },
  stillOff: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 13,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: `${colors.orange}55`,
    backgroundColor: `${colors.orange}12`,
  },
  stillOffDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.orange,
    marginTop: 5,
    marginRight: 8,
  },
  stillOffText: {
    flex: 1,
    fontSize: 11.5,
    lineHeight: 17,
    color: colors.orangeSoft,
  },
  secondaryButton: {
    alignItems: 'center',
    paddingVertical: 11,
    marginTop: 4,
  },
  secondaryButtonText: {
    fontFamily: mono,
    fontSize: 10.5,
    lineHeight: 16,
    letterSpacing: 0.4,
    color: colors.textSoft,
    textAlign: 'center',
  },
  restrictedHint: {
    ...type.small,
    fontSize: 11,
    lineHeight: 16,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 4,
    paddingHorizontal: 4,
  },
  advancedCard: {
    marginHorizontal: 20,
    marginTop: 6,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    padding: 16,
  },
  advancedTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 8,
  },
  advancedEyebrow: {
    ...type.micro,
    fontSize: 8.5,
    color: colors.faint,
    marginBottom: 3,
  },
  advancedTitle: {
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '800',
    color: colors.text,
    letterSpacing: -0.2,
  },
  advancedState: {
    fontFamily: mono,
    fontSize: 8.5,
    lineHeight: 12,
    fontWeight: '700',
    letterSpacing: 0.5,
    textAlign: 'right',
    maxWidth: 116,
  },
  advancedBody: {
    ...type.small,
    fontSize: 12,
    lineHeight: 18,
    color: colors.textSoft,
  },
  advancedNote: {
    ...type.small,
    fontSize: 11,
    lineHeight: 16,
    color: colors.muted,
    marginTop: 10,
    textAlign: 'center',
  },
  advancedWarn: {
    marginTop: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: `${colors.orange}55`,
    backgroundColor: `${colors.orange}12`,
    padding: 12,
  },
  advancedWarnText: {
    ...type.small,
    fontSize: 11.5,
    lineHeight: 17,
    color: colors.orangeSoft,
  },
  advancedOn: {
    marginTop: 8,
  },
  advancedOnText: {
    ...type.small,
    fontSize: 11.5,
    lineHeight: 17,
    color: colors.lime,
  },
  readyCard: {
    marginHorizontal: 20,
    marginTop: 6,
    borderWidth: 1,
    borderColor: colors.lime,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    padding: 18,
  },
  readyEyebrow: {
    ...type.micro,
    color: colors.lime,
    marginBottom: 6,
  },
  readyTitle: {
    ...type.h2,
    color: colors.text,
  },
  readyBody: {
    ...type.body,
    fontSize: 13.5,
    lineHeight: 20,
    marginTop: 8,
  },
  limitedBlock: {
    marginHorizontal: 20,
    marginTop: 4,
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  limitedNote: {
    ...type.small,
    fontSize: 11.5,
    lineHeight: 17,
    textAlign: 'center',
    color: colors.faint,
    maxWidth: 320,
  },
  limitedButton: {
    marginTop: 10,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  limitedButtonText: {
    fontFamily: mono,
    fontSize: 10.5,
    lineHeight: 16,
    letterSpacing: 0.6,
    color: colors.orange,
    textAlign: 'center',
    textTransform: 'uppercase',
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 24,
    alignItems: 'center',
  },
  footerLinks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 20,
    rowGap: 8,
    marginTop: 16,
  },
  privacy: {
    ...type.small,
    fontSize: 11.5,
    lineHeight: 17,
    textAlign: 'center',
    color: colors.faint,
    maxWidth: 330,
  },
  link: {
    fontFamily: mono,
    fontSize: 11,
    letterSpacing: 1,
    color: colors.lime,
    textTransform: 'uppercase',
  },
  pressed: {
    opacity: 0.7,
  },
});
