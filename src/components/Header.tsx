import React from 'react';
import {Pressable, StyleSheet, Text, View} from 'react-native';
import {colors, mono, radius, type} from '../theme';

interface Props {
  eyebrow?: string;
  title?: string;
  onBack?: () => void;
  right?: React.ReactNode;
  compact?: boolean;
}

export function Header({eyebrow, title, onBack, right, compact}: Props) {
  return (
    <View style={[styles.row, compact && styles.compact]}>
      <View style={styles.left}>
        {onBack ? (
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={({pressed}) => [styles.back, pressed && styles.pressed]}>
            <Text style={styles.backGlyph}>←</Text>
          </Pressable>
        ) : (
          <View style={styles.mark}>
            <Text style={styles.markGlyph}>↯</Text>
          </View>
        )}
        <View style={styles.titleBlock}>
          {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
          {title ? <Text style={styles.title}>{title}</Text> : null}
        </View>
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

export function Pill({
  label,
  color = colors.lime,
  onPress,
}: {
  label: string;
  color?: string;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      style={({pressed}) => [
        styles.pill,
        {borderColor: `${color}55`},
        pressed && onPress ? styles.pressed : null,
      ]}>
      <View style={[styles.dot, {backgroundColor: color}]} />
      <Text style={[styles.pillText, {color}]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
  },
  compact: {
    paddingBottom: 8,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  mark: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  markGlyph: {
    color: colors.bg,
    fontSize: 22,
    fontWeight: '900',
    marginTop: -2,
  },
  back: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  backGlyph: {
    color: colors.text,
    fontSize: 20,
    lineHeight: 22,
    marginTop: -2,
  },
  titleBlock: {
    flex: 1,
  },
  eyebrow: {
    ...type.micro,
    color: colors.lime,
    marginBottom: 2,
  },
  title: {
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '800',
    letterSpacing: -0.4,
    color: colors.text,
  },
  right: {
    marginLeft: 12,
    alignItems: 'flex-end',
  },
  pressed: {
    opacity: 0.7,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: colors.surface,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    marginRight: 6,
  },
  pillText: {
    fontFamily: mono,
    fontSize: 9.5,
    letterSpacing: 1,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
});
