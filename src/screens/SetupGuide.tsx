import React, {useEffect, useRef, useState} from 'react';
import {
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {Header, Pill} from '../components/Header';
import {PrimaryButton} from '../components/PrimaryButton';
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
    key: 'accessibility',
    field: 'accessibility',
    label: 'Turn on App blocker',
    short: 'Required to watch app launches and show the Allow prompt.',
    detail:
      'Android calls this an accessibility service. QuickRecharge only checks which app is coming to the front, shows the Allow / Keep optimised prompt for unused apps, and never reads screen content or keystrokes.',
    instructions: [
      'Tap “QuickRecharge app blocker” under Downloaded apps',
      'Turn on “Use QuickRecharge app blocker”',
      'Tap “Allow” on Android’s confirmation screen',
    ],
    action: 'Open accessibility settings',
  },
  {
    key: 'writeSettings',
    field: 'writeSettings',
    label: 'Allow screen control',
    short: 'Lets Power Mode dim the screen and shorten timeout.',
    detail:
      'Power Mode only lowers brightness and timeout when the battery needs it. It never sets them brighter or longer than your own values, and restores them when the session ends.',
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
    short: 'Stops Android from killing Power Mode in the background.',
    detail:
      'Some phones aggressively close background apps when the screen is off. Unrestricted battery keeps the blocker and session clock running.',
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
}: Props) {
  const doneCount = STEPS.filter(step => permissionOn(status, step.field)).length;
  const allDone = doneCount === STEPS.length;
  const currentIndex = STEPS.findIndex(step => !permissionOn(status, step.field));
  const accessibilityOn = permissionOn(status, 'accessibility');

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
            label={allDone ? 'Ready' : `${doneCount} / 4 ON`}
            color={allDone ? colors.lime : colors.orange}
          />
        }
      />

      <View style={styles.intro}>
        <Text style={[styles.kicker, allDone && {color: colors.lime}]}>
          {allDone ? 'SETUP COMPLETE' : 'FINISH SETUP TO ACTIVATE POWER MODE'}
        </Text>
        <Text style={styles.headline}>
          {allDone
            ? 'Everything is in place.'
            : doneCount === 0
              ? 'Four quick permissions.\nThen it actually works.'
              : doneCount === STEPS.length - 1
                ? 'One step left.\nAlmost ready.'
                : 'Keep going.\nSetup takes a minute.'}
        </Text>
        <Text style={styles.lead}>
          {allDone
            ? 'Power Mode now has the access it needs to govern every app, prompt for unused ones and start itself at 30%.'
            : `Step ${Math.max(1, currentIndex + 1)} of ${STEPS.length}. Enable each item below so Power Mode can do its job. Android will show its own confirmation for each one.`}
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
          {allDone ? '4 OF 4 ENABLED' : `${doneCount} OF 4 ENABLED`}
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
                step.key === 'accessibility'
                  ? 'Switch greyed out? Open App info'
                  : step.key === 'notifications'
                    ? 'No prompt? Open notification settings'
                    : undefined
              }
              onSecondary={
                step.key === 'accessibility'
                  ? onOpenAppInfo
                  : step.key === 'notifications'
                    ? onOpenNotificationSettings
                    : undefined
              }
            />
          );
        })}
      </View>

      {allDone ? (
        <View style={styles.readyCard}>
          <Text style={styles.readyEyebrow}>READY</Text>
          <Text style={styles.readyTitle}>Automatic protection is ready</Text>
          <Text style={styles.readyBody}>
            Power Mode starts on its own at 30%. Apps opened or allowed in the
            last 30 minutes open freely; anything else asks before it opens.
            Calls, messages, keyboard, Settings and the home screen always work.
          </Text>
          <PrimaryButton
            label="Open Power Mode dashboard"
            onPress={onContinue}
            style={{marginTop: 16}}
          />
        </View>
      ) : null}

      {!allDone && accessibilityOn ? (
        <View style={styles.limitedBlock}>
          <Text style={styles.limitedNote}>
            Not now? You can finish the remaining steps later from the dashboard.
            Power Mode will be limited until you do.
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
          diagnostics or cloud sync.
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
          <Text style={styles.currentEyebrow}>
            {index === 0 ? 'REQUIRED FIRST' : 'CURRENT STEP'}
          </Text>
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
      {step.key === 'accessibility' ? (
        <Text style={styles.restrictedHint}>
          If Android shows “Restricted setting”, open App info, tap the three dots
          and choose “Allow restricted settings”, then come back.
        </Text>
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
