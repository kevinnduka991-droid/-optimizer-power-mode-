import React from 'react';
import {Image, StyleSheet, Text, View} from 'react-native';
import {colors, mono, radius} from '../theme';
import type {NativeApp} from '../types';

const TINTS = [colors.lime, colors.orange, colors.limeSoft, colors.orangeSoft];

function tintFor(packageName: string): string {
  let hash = 0;
  for (let i = 0; i < packageName.length; i++) {
    hash = (hash * 31 + packageName.charCodeAt(i)) >>> 0;
  }
  return TINTS[hash % TINTS.length] ?? colors.lime;
}

interface Props {
  app: NativeApp;
  size?: number;
}

export function AppIcon({app, size = 46}: Props) {
  const [failed, setFailed] = React.useState(false);
  const tint = tintFor(app.packageName);
  const initial = (app.label || '?').trim().charAt(0).toUpperCase();

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius.md,
        backgroundColor: colors.surfaceRaised,
        borderWidth: 1,
        borderColor: colors.line,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}>
      {app.icon && !failed ? (
        <Image
          source={{uri: app.icon}}
          style={{width: size * 0.68, height: size * 0.68}}
          onError={() => setFailed(true)}
          resizeMode="contain"
        />
      ) : (
        <Text
          style={{
            fontFamily: mono,
            fontSize: size * 0.4,
            fontWeight: '700',
            color: tint,
          }}>
          {initial}
        </Text>
      )}
    </View>
  );
}

export const appIconStyles = StyleSheet.create({
  label: {
    fontSize: 11,
    color: colors.textSoft,
    textAlign: 'center',
    marginTop: 6,
  },
});
