import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  ViewStyle,
} from 'react-native';
import {colors, radius, type} from '../theme';

interface Props {
  label: string;
  onPress: () => void;
  variant?: 'lime' | 'orange' | 'ghost' | 'dark';
  disabled?: boolean;
  loading?: boolean;
  small?: boolean;
  style?: ViewStyle;
  accessibilityHint?: string;
}

export function PrimaryButton({
  label,
  onPress,
  variant = 'lime',
  disabled = false,
  loading = false,
  small = false,
  style,
  accessibilityHint,
}: Props) {
  const palette = {
    lime: {bg: colors.lime, fg: colors.bg, border: colors.lime},
    orange: {bg: colors.orange, fg: colors.black, border: colors.orange},
    ghost: {bg: 'transparent', fg: colors.orange, border: colors.orange},
    dark: {
      bg: colors.surfaceRaised,
      fg: colors.text,
      border: colors.lineBright,
    },
  }[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{disabled: disabled || loading}}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      disabled={disabled || loading}
      style={({pressed}) => [
        styles.base,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
        },
        small && styles.small,
        (disabled || loading) && styles.disabled,
        pressed && styles.pressed,
        style,
      ]}>
      {loading ? (
        <ActivityIndicator color={palette.fg} size="small" />
      ) : (
        <Text
          style={[
            styles.label,
            {color: palette.fg},
            small && styles.smallLabel,
          ]}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 54,
    paddingHorizontal: 22,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  small: {
    minHeight: 40,
    paddingHorizontal: 16,
  },
  label: {
    ...type.mono,
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  smallLabel: {
    fontSize: 12,
  },
  disabled: {
    opacity: 0.42,
  },
  pressed: {
    transform: [{scale: 0.985}],
    opacity: 0.9,
  },
});
