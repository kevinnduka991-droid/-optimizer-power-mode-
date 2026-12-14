import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {colors, mono} from '../theme';

interface Props {
  percent: number;
  charging?: boolean;
  color?: string;
  size?: number;
}

/**
 * A 24-tick instrument dial. No chart library, no SVG dependency.
 */
export function BatteryDial({
  percent,
  charging = false,
  color = colors.lime,
  size = 116,
}: Props) {
  const pct = Math.max(0, Math.min(100, Math.round(percent)));
  const activeTicks = Math.round((pct / 100) * 24);
  const tickColor = color;

  return (
    <View style={{width: size, height: size}}>
      {Array.from({length: 24}).map((_, index) => (
        <View
          key={index}
          pointerEvents="none"
          style={[
            styles.tickWrap,
            {
              width: size,
              height: size,
              transform: [{rotate: `${index * 15}deg`}],
            },
          ]}>
          <View
            style={{
              width: index % 6 === 0 ? 3 : 2,
              height: index % 6 === 0 ? 9 : 6,
              marginTop: 3,
              borderRadius: 2,
              backgroundColor: index < activeTicks ? tickColor : colors.line,
              opacity: index < activeTicks ? 1 : 0.6,
            }}
          />
        </View>
      ))}
      <View style={styles.center}>
        <Text style={[styles.value, {color: tickColor}]}>{pct}</Text>
        <Text style={styles.unit}>%</Text>
        {charging ? <Text style={styles.charging}>CHARGING</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  tickWrap: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'flex-start',
  },
  center: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  value: {
    fontFamily: mono,
    fontSize: 30,
    lineHeight: 33,
    fontWeight: '700',
    letterSpacing: -1.5,
  },
  unit: {
    fontFamily: mono,
    fontSize: 10,
    color: colors.muted,
    marginTop: -3,
  },
  charging: {
    fontFamily: mono,
    fontSize: 7,
    letterSpacing: 1,
    color: colors.orange,
    marginTop: 3,
  },
});
