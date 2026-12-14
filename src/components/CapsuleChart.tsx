import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {colors, mono, type} from '../theme';

interface Props {
  values: number[];
  height?: number;
  barWidth?: number;
  down?: boolean;
}

/**
 * Capsule chart of recent battery readings. Values are percentages.
 */
export function CapsuleChart({
  values,
  height = 74,
  barWidth = 9,
  down = true,
}: Props) {
  const shown = values.slice(-14);
  const placeholders = Math.max(0, 14 - shown.length);
  const min = shown.length ? Math.min(...shown) : 0;
  const max = shown.length ? Math.max(...shown) : 100;

  return (
    <View>
      <View style={[styles.chart, {height}]}>
        {Array.from({length: placeholders}).map((_, index) => (
          <View
            key={`p${index}`}
            style={[styles.track, {width: barWidth, height: height * 0.18}]}
          />
        ))}
        {shown.map((value, index) => {
          const ratio = Math.max(0.08, Math.min(1, value / 100));
          const last = index === shown.length - 1;
          return (
            <View key={index} style={[styles.track, {width: barWidth, height}]}>
              <View
                style={{
                  position: 'absolute',
                  bottom: 0,
                  width: barWidth,
                  height: Math.max(6, height * ratio),
                  borderRadius: barWidth / 2,
                  backgroundColor: last ? colors.lime : colors.limeDim,
                  opacity: last ? 1 : 0.55 + (index / shown.length) * 0.35,
                }}
              />
            </View>
          );
        })}
      </View>
      <View style={styles.scale}>
        <Text style={styles.scaleText}>
          {shown.length ? `${down ? 'LOW' : 'HI'} ${min}%` : 'NO SAMPLES YET'}
        </Text>
        <Text style={styles.scaleText}>
          {shown.length ? `HI ${max}%` : 'SAMPLING EVERY 60s'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  chart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  track: {
    borderRadius: 99,
    backgroundColor: colors.surfaceRaised,
    position: 'relative',
    overflow: 'hidden',
  },
  scale: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  scaleText: {
    ...type.micro,
    fontFamily: mono,
    color: colors.faint,
    letterSpacing: 0.8,
  },
});
