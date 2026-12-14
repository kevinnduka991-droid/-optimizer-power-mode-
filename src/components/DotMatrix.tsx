import React from 'react';
import {StyleSheet, View} from 'react-native';
import {colors} from '../theme';

interface Props {
  filled: number;
  total: number;
  columns?: number;
  color?: string;
  dimColor?: string;
  dotSize?: number;
  gap?: number;
}

/**
 * The dot matrix is the honest clock: one dot per fixed slice of real time.
 */
export function DotMatrix({
  filled,
  total,
  columns = 15,
  color = colors.lime,
  dimColor = colors.lineBright,
  dotSize = 7,
  gap = 5,
}: Props) {
  const clamped = Math.max(0, Math.min(total, Math.round(filled)));
  return (
    <View
      style={[
        styles.grid,
        {width: columns * (dotSize + gap) - gap},
      ]}>
      {Array.from({length: total}).map((_, index) => {
        const on = index < clamped;
        return (
          <View
            key={index}
            style={{
              width: dotSize,
              height: dotSize,
              borderRadius: dotSize / 2,
              marginRight: gap,
              marginBottom: gap,
              backgroundColor: on ? color : dimColor,
              opacity: on ? 1 : 0.32,
            }}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
});
