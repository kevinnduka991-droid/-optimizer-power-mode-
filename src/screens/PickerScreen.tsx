import React, {useMemo, useState} from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {AppIcon} from '../components/AppIcon';
import {Header} from '../components/Header';
import {PrimaryButton} from '../components/PrimaryButton';
import {MAX_APPS} from '../config';
import {colors, mono, radius, type} from '../theme';
import type {NativeApp} from '../types';

interface Props {
  apps: NativeApp[];
  selected: string[];
  accessibilityOn: boolean;
  starting: boolean;
  onToggle: (packageName: string) => void;
  onBack: () => void;
  onStart: () => void;
}

export function PickerScreen({
  apps,
  selected,
  accessibilityOn,
  starting,
  onToggle,
  onBack,
  onStart,
}: Props) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = needle
      ? apps.filter(
          app =>
            app.label.toLowerCase().includes(needle) ||
            app.packageName.toLowerCase().includes(needle),
        )
      : apps;
    return [...list].sort((a, b) => {
      const aSelected = selected.includes(a.packageName) ? 0 : 1;
      const bSelected = selected.includes(b.packageName) ? 0 : 1;
      if (aSelected !== bSelected) {
        return aSelected - bSelected;
      }
      return a.label.localeCompare(b.label);
    });
  }, [apps, query, selected]);

  return (
    <View style={styles.root}>
      <Header
        eyebrow="Allowed list"
        title="Six apps, max"
        onBack={onBack}
        right={
          <View style={styles.counter}>
            <Text style={styles.counterValue}>{selected.length}</Text>
            <Text style={styles.counterMax}>/ {MAX_APPS}</Text>
          </View>
        }
      />

      <View style={styles.searchWrap}>
        <Text style={styles.searchIcon}>⌕</Text>
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search installed apps"
          placeholderTextColor={colors.faint}
          style={styles.search}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          accessibilityLabel="Search installed apps"
        />
        {query.length > 0 ? (
          <Pressable
            onPress={() => setQuery('')}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Clear search">
            <Text style={styles.clear}>×</Text>
          </Pressable>
        ) : null}
      </View>

      <Text style={styles.note}>
        Calls, messages, keyboard, settings and the home screen always work.
      </Text>

      <FlatList
        data={filtered}
        keyExtractor={item => item.packageName}
        numColumns={4}
        contentContainerStyle={styles.grid}
        columnWrapperStyle={styles.column}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={28}
        windowSize={9}
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyTitle}>No apps match “{query}”.</Text>
            <Text style={styles.emptyBody}>
              Try a shorter search. Only launchable apps appear here.
            </Text>
          </View>
        }
        renderItem={({item}) => {
          const isSelected = selected.includes(item.packageName);
          const atLimit = selected.length >= MAX_APPS && !isSelected;
          return (
            <Pressable
              onPress={() => onToggle(item.packageName)}
              accessibilityRole="checkbox"
              accessibilityState={{checked: isSelected}}
              accessibilityLabel={item.label}
              style={({pressed}) => [
                styles.tile,
                pressed && styles.tilePressed,
              ]}>
              <View
                style={[
                  styles.iconWrap,
                  isSelected && styles.iconWrapSelected,
                  atLimit && styles.iconWrapDim,
                ]}>
                <AppIcon app={item} size={50} />
                {isSelected ? (
                  <View style={styles.checkBadge}>
                    <Text style={styles.checkBadgeText}>✓</Text>
                  </View>
                ) : null}
              </View>
              <Text
                style={[
                  styles.label,
                  isSelected && {color: colors.text},
                  atLimit && {color: colors.faint},
                ]}
                numberOfLines={1}>
                {item.label}
              </Text>
            </Pressable>
          );
        }}
      />

      <View style={styles.footer}>
        {!accessibilityOn ? (
          <Text style={styles.warning}>
            The blocker is off. Starting will ask you to turn it on first.
          </Text>
        ) : selected.length >= MAX_APPS ? (
          <Text style={styles.warning}>
            Limit reached. Remove an app to swap it.
          </Text>
        ) : (
          <Text style={styles.footerHint}>
            {MAX_APPS - selected.length} slot
            {MAX_APPS - selected.length === 1 ? '' : 's'} left
          </Text>
        )}
        <PrimaryButton
          label={
            selected.length === 0
              ? 'Pick at least one app'
              : `Start with ${selected.length} app${
                  selected.length === 1 ? '' : 's'
                }`
          }
          onPress={onStart}
          disabled={selected.length === 0 || !accessibilityOn}
          loading={starting}
        />
        <PrimaryButton
          label="Save and go back"
          variant="dark"
          small
          onPress={onBack}
          style={{marginTop: 9}}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  counter: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  counterValue: {
    fontFamily: mono,
    fontSize: 24,
    fontWeight: '700',
    color: colors.lime,
    letterSpacing: -1,
  },
  counterMax: {
    fontFamily: mono,
    fontSize: 11,
    color: colors.faint,
    marginLeft: 3,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 20,
    marginTop: 2,
    paddingHorizontal: 14,
    height: 46,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  searchIcon: {
    color: colors.muted,
    fontSize: 18,
    marginRight: 8,
    marginTop: -2,
  },
  search: {
    flex: 1,
    color: colors.text,
    fontSize: 14,
    paddingVertical: 0,
  },
  clear: {
    color: colors.muted,
    fontSize: 20,
    lineHeight: 22,
    paddingHorizontal: 4,
  },
  note: {
    ...type.small,
    fontSize: 11,
    color: colors.faint,
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 6,
  },
  grid: {
    paddingHorizontal: 14,
    paddingBottom: 16,
  },
  column: {
    justifyContent: 'flex-start',
  },
  tile: {
    width: '25%',
    alignItems: 'center',
    paddingVertical: 9,
    paddingHorizontal: 2,
  },
  tilePressed: {
    opacity: 0.7,
  },
  iconWrap: {
    borderRadius: radius.md,
    padding: 2,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  iconWrapSelected: {
    borderColor: colors.lime,
    backgroundColor: `${colors.lime}12`,
  },
  iconWrapDim: {
    opacity: 0.45,
  },
  checkBadge: {
    position: 'absolute',
    right: -5,
    top: -5,
    width: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.bg,
  },
  checkBadgeText: {
    color: colors.bg,
    fontSize: 8,
    fontWeight: '900',
  },
  label: {
    fontSize: 10.5,
    lineHeight: 14,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 5,
    width: '100%',
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 16,
    backgroundColor: colors.bg,
  },
  footerHint: {
    ...type.micro,
    textAlign: 'center',
    color: colors.faint,
    marginBottom: 10,
  },
  warning: {
    ...type.small,
    fontSize: 11,
    textAlign: 'center',
    color: colors.orange,
    marginBottom: 10,
  },
  emptyWrap: {
    paddingTop: 60,
    paddingHorizontal: 30,
    alignItems: 'center',
  },
  emptyTitle: {
    ...type.h2,
    fontSize: 17,
    textAlign: 'center',
  },
  emptyBody: {
    ...type.small,
    textAlign: 'center',
    marginTop: 8,
  },
});
