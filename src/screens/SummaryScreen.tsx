import React from 'react';
import {ScrollView, Share, StyleSheet, Text, View} from 'react-native';
import {BatteryDial} from '../components/BatteryDial';
import {DotMatrix} from '../components/DotMatrix';
import {Header} from '../components/Header';
import {Panel} from '../components/Panel';
import {PrimaryButton} from '../components/PrimaryButton';
import {formatDuration} from '../format';
import {colors, mono, type} from '../theme';
import type {SessionSummary} from '../types';

interface Props {
  summary: SessionSummary;
  onDone: () => void;
}

export function SummaryScreen({summary, onDone}: Props) {
  const dotMinutes = Math.max(1, Math.ceil(summary.targetMinutes / 30));
  const dots = Math.min(30, Math.round(summary.durationMinutes / dotMinutes));

  const share = async () => {
    const from =
      summary.startLevel != null ? `${summary.startLevel}%` : 'a full battery';
    const chargingNote = summary.chargedDuringSession
      ? ' Charging time is excluded from the clock.'
      : '';
    try {
      await Share.share({
        title: 'QuickRecharge result',
        message:
          `QuickRecharge Power Mode: ${formatDuration(summary.durationMinutes)} ` +
          `on battery from ${from} to ${summary.endLevel}%.${chargingNote} ` +
          `${summary.recentAppCount} recent at start, ${summary.blockedCount} prompt${summary.blockedCount === 1 ? '' : 's'} blocked.`,
      });
    } catch {
      // The user dismissed the share sheet, or no share target exists.
    }
  };

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}>
      <Header eyebrow="Session complete" title="Power Mode off" />

      <View style={styles.hero}>
        <Text style={styles.kicker}>YOU GOT</Text>
        <Text style={styles.duration}>
          {formatDuration(summary.durationMinutes)}
        </Text>
        <Text style={styles.sub}>
          {summary.chargedDuringSession
            ? `on battery • started at ${
                summary.startLevel != null ? `${summary.startLevel}%` : '—'
              } • ended at ${summary.endLevel}% • charging paused the clock`
            : `from ${summary.startLevel != null ? `${summary.startLevel}%` : '—'} to ${
                summary.endLevel
              }%`}
          {summary.autoStarted
            ? ` • auto-started at ${summary.startLevel ?? 30}%`
            : ''}
        </Text>
      </View>

      <View style={styles.dialWrap}>
        <BatteryDial
          percent={summary.endLevel}
          color={summary.endLevel <= 15 ? colors.orange : colors.lime}
          size={132}
        />
        <Text style={styles.dialCaption}>BATTERY AT END</Text>
      </View>

      <Panel title="Session card" right="COUNTS ONLY">
        <View style={styles.stats}>
          <Stat
            label="TARGET"
            value={formatDuration(summary.targetMinutes)}
          />
          <Stat label="RECENT" value={`${summary.recentAppCount}`} />
          <Stat label="BLOCKED" value={`${summary.blockedCount}`} />
        </View>
        <View style={styles.matrixWrap}>
          <DotMatrix
            total={30}
            filled={dots}
            columns={15}
            dotSize={6}
            gap={4}
            color={summary.durationMinutes >= summary.targetMinutes
              ? colors.lime
              : colors.orange}
          />
          <Text style={styles.matrixCaption}>
            {dots} × {dotMinutes} MIN • {summary.durationMinutes} MIN TOTAL
          </Text>
        </View>
      </Panel>

      <View style={styles.actions}>
        <PrimaryButton label="Share result" onPress={() => void share()} />
        <PrimaryButton
          label="Done"
          variant="dark"
          onPress={onDone}
          style={{marginTop: 9}}
        />
      </View>

      <Text style={styles.honest}>
        This is measured from your own session, not a promise. The clock counts
        only time on battery while Power Mode is on. To see the real difference,
        run the same phone without Power Mode under similar use.
      </Text>
    </ScrollView>
  );
}

function Stat({label, value}: {label: string; value: string}) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingBottom: 44,
    alignItems: 'stretch',
  },
  hero: {
    paddingHorizontal: 22,
    paddingTop: 8,
    paddingBottom: 6,
  },
  kicker: {
    ...type.micro,
    color: colors.orange,
    marginBottom: 4,
  },
  duration: {
    fontFamily: mono,
    fontSize: 62,
    lineHeight: 66,
    fontWeight: '700',
    letterSpacing: -3.5,
    color: colors.lime,
  },
  sub: {
    ...type.body,
    marginTop: 4,
    color: colors.muted,
  },
  dialWrap: {
    alignItems: 'center',
    paddingVertical: 18,
  },
  dialCaption: {
    ...type.micro,
    fontSize: 8.5,
    color: colors.faint,
    marginTop: 6,
  },
  stats: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 18,
  },
  stat: {
    flex: 1,
  },
  statValue: {
    fontFamily: mono,
    fontSize: 22,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -1,
  },
  statLabel: {
    ...type.micro,
    fontSize: 8.5,
    color: colors.faint,
    marginTop: 3,
  },
  matrixWrap: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingTop: 15,
    alignItems: 'center',
  },
  matrixCaption: {
    ...type.micro,
    fontSize: 8.5,
    color: colors.faint,
    marginTop: 11,
  },
  actions: {
    paddingHorizontal: 20,
    paddingTop: 4,
  },
  honest: {
    ...type.small,
    fontSize: 11,
    color: colors.faint,
    textAlign: 'center',
    lineHeight: 17,
    paddingHorizontal: 28,
    marginTop: 22,
  },
});
