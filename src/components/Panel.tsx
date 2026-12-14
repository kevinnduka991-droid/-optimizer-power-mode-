import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {colors, radius, type} from '../theme';

interface Props {
  title?: string;
  right?: string;
  children: React.ReactNode;
  accent?: string;
  style?: object;
}

export function Panel({title, right, children, accent, style}: Props) {
  return (
    <View style={[styles.panel, style]}>
      {accent ? <View style={[styles.accent, {backgroundColor: accent}]} /> : null}
      {title ? (
        <View style={styles.header}>
          <Text style={type.micro}>{title}</Text>
          {right ? <Text style={styles.right}>{right}</Text> : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    overflow: 'hidden',
  },
  accent: {
    position: 'absolute',
    left: 0,
    top: 16,
    bottom: 16,
    width: 3,
    borderTopRightRadius: 3,
    borderBottomRightRadius: 3,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  right: {
    ...type.micro,
    color: colors.faint,
  },
});
