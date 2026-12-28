import React from 'react';
import {Pressable, ScrollView, StyleSheet, Text, View} from 'react-native';
import {BatteryDial} from '../components/BatteryDial';
import {CapsuleChart} from '../components/CapsuleChart';
import {DotMatrix} from '../components/DotMatrix';
import {Header, Pill} from '../components/Header';
import {Panel} from '../components/Panel';
import {PrimaryButton} from '../components/PrimaryButton';
import {BLOCKER_PAUSE_MINUTES, RECENT_WINDOW_MINUTES} from '../config';
import {formatDuration} from '../format';
import {colors, levelColor, levelLabel, mono, type} from '../theme';
import type {BatterySample, OptimizerStatus} from '../types';

const DOT_COUNT = 30;

interface Props {
  status: OptimizerStatus;
  samples: BatterySample[];
  ending: boolean;
  onEnd: () => void;
  onDiagnostics: () => void;
  onFixBlocker: () => void;
  onFixWriteSettings: () => void;
  onFixBattery: () => void;
  onPauseBlocker: (minutes: number) => void;
  onOpenBatterySaver: () => void;
}

export function ActiveScreen({
  status,
  samples,
  ending,
  onEnd,
  onDiagnostics,
  onFixBlocker,
  onFixWriteSettings,
  onFixBattery,
  onPauseBlocker,
  onOpenBatterySaver,
}: Props) {
  const accent = levelColor(status.policy.level);
  const strictEnabled = Boolean(status.strictModeEnabled);
  const strictActive = Boolean(status.strictBlockingActive);
  const blockerPaused = Boolean(status.blockerPaused);
  const accessibilityOn = Boolean(status.permissions.accessibility);
  const overTarget = status.remainingMinutes <= 0;
  const progress = Math.min(
    1,
    Math.max(0, status.elapsedMinutes / Math.max(1, status.targetMinutes)),
  );
  const dotMinutes = Math.max(1, Math.ceil(status.targetMinutes / DOT_COUNT));
  const dots = Math.min(
    DOT_COUNT,
    Math.max(0, Math.round(status.elapsedMinutes / dotMinutes)),
  );
  const values = samples.map(sample => sample.level);

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}>
      <Header
        eyebrow="Power Mode / On"
        title="Session running"
        right={<Pill label="Log" onPress={onDiagnostics} />}
      />

      <View style={styles.heroCard}>
        <View style={styles.heroLeft}>
          <Text style={styles.heroLabel}>REMAINING</Text>
          <Text style={[styles.heroValue, overTarget && {color: colors.orange}]}>
            {overTarget ? '0m' : formatDuration(status.remainingMinutes)}
          </Text>
          <Text style={styles.heroCaption}>
            {overTarget
              ? 'TARGET REACHED • STILL RUNNING'
              : `OF ${formatDuration(status.targetMinutes).toUpperCase()} TARGET`}
          </Text>
          {status.autoStarted ? (
            <Text style={styles.autoTag}>
              AUTO-STARTED AT {status.startLevel ?? status.autoStartLevel}%
            </Text>
          ) : null}
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${Math.round(progress * 100)}%`,
                  backgroundColor: overTarget ? colors.orange : colors.lime,
                },
              ]}
            />
          </View>
          <Text style={styles.elapsedText}>
            {formatDuration(status.elapsedMinutes)} elapsed • started at{' '}
            {status.startLevel != null ? `${status.startLevel}%` : '—'}
          </Text>
        </View>
        <BatteryDial
          percent={status.batteryLevel}
          charging={status.charging}
          color={status.charging ? colors.orange : accent}
        />
      </View>

      {status.charging ? (
        <View style={styles.infoBanner}>
          <Text style={styles.infoText}>
            Charging — power control is paused while the phone is plugged in.
          </Text>
        </View>
      ) : null}

      {!strictEnabled ? (
        <View style={styles.infoBanner}>
          <Text style={styles.infoText}>
            Safe mode is active. Apps open freely; screen control and background
            trimming are working. Strict app prompting is optional in setup.
          </Text>
        </View>
      ) : !accessibilityOn ? (
        <Pressable onPress={onFixBlocker} style={styles.warnBanner}>
          <View style={styles.warnDot} />
          <Text style={styles.warnText}>
            Strict mode is on but Android accessibility is off, so unused apps
            will not prompt. Turn on the QuickRecharge app blocker to finish
            strict setup.
          </Text>
          <Text style={styles.warnAction}>FIX</Text>
        </Pressable>
      ) : blockerPaused ? (
        <View style={styles.infoBanner}>
          <Text style={styles.infoText}>
            Strict prompts are paused. Apps open freely until you resume or the
            pause ends.
          </Text>
        </View>
      ) : null}

      {!status.permissions.writeSettings ? (
        <Pressable onPress={onFixWriteSettings} style={styles.warnBanner}>
          <View style={styles.warnDot} />
          <Text style={styles.warnText}>
            Screen dimming is off. Allow “modify system settings” to let Power
            Mode manage brightness.
          </Text>
          <Text style={styles.warnAction}>FIX</Text>
        </Pressable>
      ) : null}

      {!status.permissions.batteryOptimizationIgnored ? (
        <Pressable onPress={onFixBattery} style={styles.warnBanner}>
          <View style={styles.warnDot} />
          <Text style={styles.warnText}>
            Battery optimisation is still on. Some phones will kill the session
            when the screen is off.
          </Text>
          <Text style={styles.warnAction}>FIX</Text>
        </Pressable>
      ) : null}

      {strictActive ? (
        <Panel
          title="Strict app blocking"
          right={blockerPaused ? 'PAUSED' : 'ACTIVE'}
          accent={blockerPaused ? colors.orange : colors.lime}>
          <Text style={styles.strictBody}>
            {blockerPaused
              ? `Prompts are paused. Resume now or wait until the ${BLOCKER_PAUSE_MINUTES}-minute pause ends.`
              : `Apps unused for ${RECENT_WINDOW_MINUTES} minutes ask Allow / Keep optimised before opening. Pause prompts if you need uninterrupted app switching.`}
          </Text>
          <View style={styles.strictActions}>
            <PrimaryButton
              label={blockerPaused ? 'Resume prompts' : `Pause prompts ${BLOCKER_PAUSE_MINUTES}m`}
              variant="dark"
              small
              onPress={() => onPauseBlocker(blockerPaused ? 0 : BLOCKER_PAUSE_MINUTES)}
            />
            <PrimaryButton
              label={status.batterySaverOn ? 'Battery Saver is ON' : 'Open Battery Saver'}
              variant="ghost"
              small
              onPress={onOpenBatterySaver}
            />
          </View>
        </Panel>
      ) : (
        <Panel
          title="Android Battery Saver"
          right={status.batterySaverOn ? 'ON' : 'OFF'}
          accent={status.batterySaverOn ? colors.lime : colors.orange}>
          <Text style={styles.strictBody}>
            Android does not allow QuickRecharge to switch system Battery Saver
            silently. Open the system toggle to turn it on or off yourself.
          </Text>
          <View style={styles.strictActions}>
            <PrimaryButton
              label="Open Battery Saver settings"
              variant="dark"
              small
              onPress={onOpenBatterySaver}
            />
          </View>
        </Panel>
      )}

      <Panel title="Session clock" right={`${dotMinutes} MIN / DOT`}>
        <View style={styles.matrixCenter}>
          <DotMatrix
            total={DOT_COUNT}
            filled={dots}
            columns={15}
            dotSize={7}
            gap={5}
            color={overTarget ? colors.orange : colors.lime}
          />
        </View>
        <Text style={styles.matrixCaption}>
          {status.elapsedMinutes} MIN INTO THE SESSION •{' '}
          {status.recentAppCount} RECENT APP{status.recentAppCount === 1 ? '' : 'S'}
        </Text>
      </Panel>

      <Panel
        title="App rule"
        right={
          strictActive
            ? `${status.recentWindowMinutes} MIN WINDOW`
            : 'SAFE MODE'
        }>
        <View style={styles.appRuleTop}>
          <Text style={styles.appRuleValue}>{status.recentAppCount}</Text>
          <Text style={styles.appRuleLabel}>
            app{status.recentAppCount === 1 ? '' : 's'} in use or recently used
          </Text>
        </View>
        <Text style={styles.appRuleBody}>
          {strictActive
            ? `Apps opened or allowed in the last ${status.recentWindowMinutes} minutes open freely. Opening any other app shows an Allow / Keep optimised window first — Allow adds it to the window, Keep optimised sends it Home.${blockerPaused ? ' Prompts are paused right now.' : ''}`
            : strictEnabled
              ? 'Strict mode is on, but Android accessibility is not active, so launches are not prompted. Turn on the QuickRecharge app blocker to finish strict setup.'
              : 'Safe mode leaves app launches alone. Recent-use counting needs the optional accessibility service; without it the recent count may stay at zero. Power control still trims unused cached processes when conserving.'}
        </Text>
      </Panel>

      <Panel
        title="Auto power control"
        right={levelLabel(status.policy.level)}
        accent={accent}>
        <View style={styles.policyHeader}>
          <Text style={[styles.policyLevel, {color: accent}]}>
            {levelLabel(status.policy.level)}
          </Text>
          <Text style={styles.policyReason}>{status.policy.reason}</Text>
        </View>
        <View style={styles.metrics}>
          <Metric
            label="Brightness"
            value={`${Math.round((status.policy.brightness / 255) * 100)}%`}
          />
          <Metric
            label="Timeout"
            value={`${Math.round(status.policy.screenTimeoutMs / 1000)}s`}
          />
          <Metric
            label="Background"
            value={status.policy.trimBackground ? 'TRIMMING' : 'NORMAL'}
            accent={status.policy.trimBackground}
          />
        </View>
        <View style={styles.counters}>
          <Counter label="BLOCKED" value={status.blockedCount} />
          <Counter label="TRIMMED" value={status.trimmedCount} />
          <Counter label="RECENT" value={status.recentAppCount} />
        </View>
      </Panel>

      <Panel
        title="Battery trend"
        right={`${samples.length} SAMPLE${samples.length === 1 ? '' : 'S'}`}>
        <CapsuleChart values={values} />
        <Text style={styles.chartNote}>
          Readings every 60 seconds. A sharper slope means faster drain.
        </Text>
      </Panel>

      <View style={styles.endBlock}>
        <PrimaryButton
          label={ending ? 'Ending…' : 'End Power Mode'}
          variant="ghost"
          onPress={onEnd}
          loading={ending}
        />
        <Text style={styles.endHint}>
          Ending restores your own brightness and screen timeout. At or below
          30%, auto-start stays paused until the battery charges above 30%.
        </Text>
      </View>
    </ScrollView>
  );
}

function Metric({
  label,
  value,
  accent,
}: {
  label: string;
  value: string;
  accent?: boolean;
}) {
  return (
    <View style={styles.metric}>
      <Text style={[styles.metricValue, accent && {color: colors.orange}]}>
        {value}
      </Text>
      <Text style={styles.metricLabel}>{label}</Text>
    </View>
  );
}

function Counter({label, value}: {label: string; value: number}) {
  return (
    <View style={styles.counter}>
      <Text style={styles.counterValue}>{value}</Text>
      <Text style={styles.counterLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingBottom: 44,
  },
  heroCard: {
    marginHorizontal: 20,
    marginTop: 2,
    marginBottom: 14,
    padding: 18,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
  },
  heroLeft: {
    flex: 1,
    paddingRight: 10,
  },
  heroLabel: {
    ...type.micro,
    color: colors.lime,
    marginBottom: 6,
  },
  heroValue: {
    fontFamily: mono,
    fontSize: 46,
    lineHeight: 50,
    fontWeight: '700',
    letterSpacing: -2.4,
    color: colors.text,
  },
  heroCaption: {
    ...type.micro,
    fontSize: 8.5,
    color: colors.faint,
    marginTop: 5,
    letterSpacing: 0.7,
  },
  autoTag: {
    ...type.micro,
    fontSize: 8.5,
    color: colors.lime,
    marginTop: 6,
  },
  progressTrack: {
    height: 5,
    borderRadius: 99,
    backgroundColor: colors.surfaceRaised,
    marginTop: 16,
    overflow: 'hidden',
  },
  progressFill: {
    height: 5,
    borderRadius: 99,
  },
  elapsedText: {
    ...type.micro,
    fontSize: 8.5,
    color: colors.muted,
    marginTop: 8,
    letterSpacing: 0.5,
    textTransform: 'none',
  },
  infoBanner: {
    marginHorizontal: 20,
    marginBottom: 12,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: `${colors.orange}44`,
    backgroundColor: `${colors.orange}10`,
  },
  infoText: {
    ...type.small,
    color: colors.orangeSoft,
    fontSize: 11.5,
  },
  strictBody: {
    ...type.small,
    fontSize: 11.5,
    lineHeight: 17,
    color: colors.textSoft,
  },
  strictActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  warnBanner: {
    marginHorizontal: 20,
    marginBottom: 12,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: `${colors.orange}55`,
    backgroundColor: `${colors.orange}0D`,
    flexDirection: 'row',
    alignItems: 'center',
  },
  warnDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.orange,
    marginRight: 9,
  },
  warnText: {
    flex: 1,
    fontSize: 11,
    lineHeight: 16,
    color: colors.textSoft,
  },
  warnAction: {
    fontFamily: mono,
    fontSize: 9,
    letterSpacing: 1,
    color: colors.orange,
    marginLeft: 10,
  },
  matrixCenter: {
    alignItems: 'center',
    paddingVertical: 4,
  },
  matrixCaption: {
    ...type.micro,
    fontSize: 8.5,
    color: colors.faint,
    textAlign: 'center',
    marginTop: 13,
  },
  appRuleTop: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginBottom: 8,
  },
  appRuleValue: {
    fontFamily: mono,
    fontSize: 30,
    fontWeight: '700',
    color: colors.lime,
    letterSpacing: -1,
    marginRight: 8,
  },
  appRuleLabel: {
    ...type.small,
    fontSize: 12,
    color: colors.textSoft,
    flex: 1,
  },
  appRuleBody: {
    ...type.small,
    fontSize: 11.5,
    lineHeight: 17,
    color: colors.muted,
  },
  policyHeader: {
    marginBottom: 14,
  },
  policyLevel: {
    fontFamily: mono,
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 1.5,
  },
  policyReason: {
    ...type.small,
    fontSize: 11,
    marginTop: 3,
  },
  metrics: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: 14,
  },
  metric: {
    flex: 1,
  },
  metricValue: {
    fontFamily: mono,
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.8,
    color: colors.text,
  },
  metricLabel: {
    ...type.micro,
    fontSize: 8.5,
    marginTop: 3,
    color: colors.faint,
  },
  counters: {
    flexDirection: 'row',
    marginTop: 16,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  counter: {
    flex: 1,
    alignItems: 'center',
  },
  counterValue: {
    fontFamily: mono,
    fontSize: 18,
    color: colors.textSoft,
  },
  counterLabel: {
    ...type.micro,
    fontSize: 8,
    color: colors.faint,
    marginTop: 2,
  },
  chartNote: {
    ...type.small,
    fontSize: 10.5,
    color: colors.faint,
    marginTop: 12,
  },
  endBlock: {
    paddingHorizontal: 20,
    paddingTop: 6,
  },
  endHint: {
    ...type.small,
    fontSize: 10.5,
    textAlign: 'center',
    marginTop: 10,
    color: colors.faint,
  },
});
