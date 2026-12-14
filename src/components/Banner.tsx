import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {colors, mono, radius} from '../theme';

interface Props {
  message: string;
  tone: 'error' | 'notice';
  onDismiss: () => void;
}

export function Banner({message, tone, onDismiss}: Props) {
  const color = tone === 'error' ? colors.danger : colors.lime;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={[styles.wrap, {borderColor: `${color}66`}]}>
      <View style={[styles.rail, {backgroundColor: color}]} />
      <Text style={[styles.text, {color}]}>{message}</Text>
      <Pressable
        onPress={onDismiss}
        accessibilityRole="button"
        accessibilityLabel="Dismiss message"
        hitSlop={12}
        style={styles.close}>
        <Text style={[styles.closeText, {color}]}>×</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: 11,
    paddingLeft: 14,
    paddingRight: 10,
    overflow: 'hidden',
  },
  rail: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 3,
  },
  text: {
    flex: 1,
    fontFamily: mono,
    fontSize: 11,
    lineHeight: 16,
    letterSpacing: 0.3,
  },
  close: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  closeText: {
    fontSize: 20,
    lineHeight: 22,
  },
});
