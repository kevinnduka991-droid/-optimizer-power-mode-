import React from 'react';
import {ActivityIndicator, StyleSheet, Text, View} from 'react-native';
import {colors, mono, type} from '../theme';
import {PrimaryButton} from '../components/PrimaryButton';

export function BootScreen() {
  return (
    <View style={styles.root}>
      <View style={styles.mark}>
        <Text style={styles.markGlyph}>↯</Text>
      </View>
      <Text style={styles.name}>QUICKRECHARGE</Text>
      <Text style={styles.sub}>POWER MODE / V8</Text>
      <ActivityIndicator color={colors.lime} style={{marginTop: 28}} />
      <Text style={styles.loading}>Warming up the instruments…</Text>
    </View>
  );
}

export function UnsupportedScreen({onRetry}: {onRetry: () => void}) {
  return (
    <View style={styles.root}>
      <View style={[styles.mark, {backgroundColor: colors.orange}]}>
        <Text style={styles.markGlyph}>!</Text>
      </View>
      <Text style={styles.name}>NATIVE MODULE MISSING</Text>
      <Text style={styles.body}>
        The JavaScript bundle loaded, but the Android side did not. The app
        cannot block apps or control power without it.
      </Text>
      <Text style={styles.code}>
        1. node setup.js{'\n'}
        2. npm run android
      </Text>
      <Text style={styles.body}>
        If you installed an APK, reinstall the full build. A JS-only bundle
        cannot work.
      </Text>
      <PrimaryButton
        label="Try again"
        onPress={onRetry}
        style={{marginTop: 22, alignSelf: 'stretch'}}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 30,
  },
  mark: {
    width: 66,
    height: 66,
    borderRadius: 20,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  markGlyph: {
    color: colors.bg,
    fontSize: 38,
    fontWeight: '900',
    marginTop: -3,
  },
  name: {
    fontFamily: mono,
    fontSize: 21,
    letterSpacing: 4,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
  },
  sub: {
    ...type.micro,
    color: colors.faint,
    marginTop: 6,
  },
  loading: {
    ...type.small,
    fontSize: 11,
    marginTop: 12,
    color: colors.faint,
  },
  body: {
    ...type.body,
    textAlign: 'center',
    marginTop: 16,
    fontSize: 13,
    lineHeight: 20,
    color: colors.muted,
  },
  code: {
    fontFamily: mono,
    fontSize: 12,
    lineHeight: 20,
    color: colors.lime,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 16,
    marginTop: 16,
    alignSelf: 'stretch',
    textAlign: 'center',
  },
});
