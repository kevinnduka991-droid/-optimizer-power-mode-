import React from 'react';
import {ScrollView, StyleSheet, Text, View} from 'react-native';
import {Header, Pill} from '../components/Header';
import {Panel} from '../components/Panel';
import {PrimaryButton} from '../components/PrimaryButton';
import {watcherAgeLabel, watcherStale} from '../health';
import {colors, mono, type} from '../theme';
import type {DeviceInfo, LicenseState, OptimizerStatus} from '../types';

interface Props {
  status: OptimizerStatus | null;
  device: DeviceInfo | null;
  license: LicenseState | null;
  restarting: boolean;
  onBack: () => void;
  onOpenAppInfo: () => void;
  onOpenBatterySettings: () => void;
  onRestartWatcher: () => void;
}

interface BrandGuide {
  id: string;
  match: RegExp;
  brand: string;
  family: string;
  steps: string[];
}

const GUIDES: BrandGuide[] = [
  {
    id: 'transsion',
    match: /itel|tecno|infinix|transsion/i,
    brand: 'Itel / Tecno / Infinix',
    family: 'Transsion (HiOS / XOS)',
    steps: [
      'Settings → Battery → Battery optimisation (or Power saving) → QuickRecharge → Don’t optimise / Unrestricted.',
      'Phone Manager / iManager → App freezer or Auto-start → allow QuickRecharge to run in the background.',
      'Recent apps → tap the lock icon on QuickRecharge so the system does not clear it.',
      'Boot restart was verified on Itel A673L / Android 15. Other Transsion models can differ.',
    ],
  },
  {
    id: 'xiaomi',
    match: /xiaomi|redmi|poco/i,
    brand: 'Xiaomi / Redmi / POCO',
    family: 'MIUI / HyperOS',
    steps: [
      'Settings → Apps → Manage apps → QuickRecharge → Battery saver → No restrictions.',
      'On the same app info screen, turn Autostart on.',
      'Settings → Battery & performance → Battery saver → No restrictions for QuickRecharge.',
      'Lock QuickRecharge in the recents view. Not yet verified on a Xiaomi device.',
    ],
  },
  {
    id: 'samsung',
    match: /samsung/i,
    brand: 'Samsung',
    family: 'One UI',
    steps: [
      'Settings → Battery → Background usage limits → Never sleeping apps → add QuickRecharge.',
      'Settings → Apps → QuickRecharge → Battery → Unrestricted.',
      'Do not enable “Put unused apps to sleep” for QuickRecharge. Not yet verified on a Samsung device.',
    ],
  },
  {
    id: 'oppo',
    match: /oppo|realme|oneplus/i,
    brand: 'Oppo / Realme / OnePlus',
    family: 'ColorOS / OxygenOS',
    steps: [
      'Settings → Battery → More settings → Battery optimisation → QuickRecharge → Don’t optimise.',
      'Settings → Apps → App management → QuickRecharge → Auto launch → allow.',
      'Lock QuickRecharge in recents. Not yet verified on an Oppo/Realme/OnePlus device.',
    ],
  },
  {
    id: 'vivo',
    match: /vivo|iqoo/i,
    brand: 'Vivo / iQOO',
    family: 'Funtouch OS / OriginOS',
    steps: [
      'Settings → Battery → Background power consumption management → QuickRecharge → Allow background activity.',
      'i Manager → App manager → Autostart → allow QuickRecharge.',
      'Lock QuickRecharge in recents. Not yet verified on a Vivo/iQOO device.',
    ],
  },
  {
    id: 'huawei',
    match: /huawei|honor/i,
    brand: 'Huawei / Honor',
    family: 'EMUI / MagicOS',
    steps: [
      'Settings → Apps → QuickRecharge → Battery → App launch → switch to Manage manually.',
      'Enable Auto-launch, Secondary launch and Run in background.',
      'Not yet verified on a Huawei/Honor device.',
    ],
  },
  {
    id: 'stock',
    match: /google|pixel|motorola|nokia|sony|nothing|oneplus|android/i,
    brand: 'Stock Android / Pixel',
    family: 'Android 12–15',
    steps: [
      'Settings → Apps → QuickRecharge → Battery → Unrestricted.',
      'Setup’s “Keep the session alive” step already turns off battery optimisation for QuickRecharge.',
      'If the watcher stops, open this screen and tap Restart watcher.',
    ],
  },
];

function guideFor(device: DeviceInfo | null): BrandGuide {
  const text = `${device?.brand ?? ''} ${device?.model ?? ''}`;
  return (
    GUIDES.find(guide => guide.match.test(text)) ??
    GUIDES[GUIDES.length - 1]!
  );
}

export function ResilienceScreen({
  status,
  device,
  license,
  restarting,
  onBack,
  onOpenAppInfo,
  onOpenBatterySettings,
  onRestartWatcher,
}: Props) {
  const current = guideFor(device);
  const paused = Boolean(status?.watcherPaused);
  const stale = watcherStale(status);
  const watcherReady = Boolean(status?.watcherRunning) && !stale;
  const lastTickLabel = paused
    ? 'PAUSED'
    : !status?.watcherRunning
      ? 'STOPPED'
      : watcherAgeLabel(status);

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}>
      <Header
        eyebrow="OEM survival"
        title="Keep it alive"
        onBack={onBack}
        right={<Pill label={watcherReady ? 'Watcher healthy' : 'Needs attention'} color={watcherReady ? colors.lime : colors.orange} />}
      />

      <View style={styles.lead}>
        <Text style={styles.leadKicker}>SOME PHONES KILL BACKGROUND APPS</Text>
        <Text style={styles.leadTitle}>
          One minute of setup now keeps the 30% watcher running all day.
        </Text>
        <Text style={styles.leadBody}>
          Android allows QuickRecharge’s foreground service, but many brands add
          their own battery manager. These steps are generic for each family —
          names can differ by model and system update.
        </Text>
      </View>

      <Panel
        title="Watcher health"
        right={lastTickLabel}
        accent={watcherReady ? colors.lime : colors.orange}>
        <Row
          label="Foreground watcher"
          value={
            paused
              ? 'PAUSED'
              : !status?.watcherRunning
                ? 'STOPPED'
                : stale
                  ? 'STALE'
                  : 'RUNNING'
          }
          ok={watcherReady}
        />
        <Row
          label="Last tick"
          value={lastTickLabel}
          ok={Boolean(status?.watcherRunning) && !stale}
        />
        <Row
          label="Auto-start"
          value={
            status?.autoStartSuppressed
              ? `PAUSED BELOW ${status.autoStartLevel}%`
              : `AT ${status?.autoStartLevel ?? 30}%`
          }
          ok={!status?.autoStartSuppressed}
        />
        <Row
          label="Trial & licence"
          value={
            license?.debugBypass
              ? 'DEBUG BYPASS'
              : license?.entitlementValid
                ? 'LICENSED'
                : license?.trialActive
                  ? `TRIAL · ${license.trialDaysLeft}D LEFT`
                  : license?.trialExpired
                    ? 'TRIAL ENDED'
                    : 'LOCKED'
          }
          ok={Boolean(license?.unlocked)}
        />
        <Text style={styles.help}>
          {paused
            ? 'The watcher is paused because Delete my data stopped it. Tap Restart watcher (or start Power Mode) to arm auto-start at 30% again.'
            : !status?.watcherRunning
              ? 'The watcher is not running. It needs a licence, Android’s battery exemption and notifications enabled. Safe mode does not need the app blocker permission. Check the items below, then restart it.'
              : stale
                ? 'The watcher has not ticked for over 3 minutes. An OEM battery manager may have frozen it. Follow the steps below, then restart the watcher.'
                : `Healthy: the watcher ticked ${watcherAgeLabel(status).toLowerCase()}. It checks the battery at least once a minute and wakes on battery changes.`}
        </Text>
        <View style={styles.actions}>
          <PrimaryButton
            label={restarting ? 'Restarting…' : 'Restart watcher'}
            small
            loading={restarting}
            onPress={onRestartWatcher}
            style={{flex: 1}}
          />
          <PrimaryButton
            label="Battery settings"
            variant="dark"
            small
            onPress={onOpenBatterySettings}
            style={{flex: 1}}
          />
          <PrimaryButton
            label="App info"
            variant="dark"
            small
            onPress={onOpenAppInfo}
            style={{flex: 1}}
          />
        </View>
      </Panel>

      <Panel title="For your phone" right={current.brand.toUpperCase()}>
        <Text style={styles.brandTitle}>{current.brand}</Text>
        <Text style={styles.brandFamily}>{current.family}</Text>
        {current.steps.map((step, index) => (
          <View key={step} style={styles.stepRow}>
            <Text style={styles.stepNumber}>
              {String(index + 1).padStart(2, '0')}
            </Text>
            <Text style={styles.stepText}>{step}</Text>
          </View>
        ))}
        <Text style={styles.help}>
          Detected: {device ? `${device.brand} ${device.model} • Android ${device.osVersion}` : 'unknown device'}.
        </Text>
      </Panel>

      <Panel title="All brands" right="GENERIC STEPS">
        {GUIDES.filter(guide => guide.id !== current.id).map((guide, index, all) => (
          <View
            key={guide.id}
            style={[styles.otherBlock, index === all.length - 1 && styles.otherLast]}>
            <Text style={styles.otherTitle}>{guide.brand}</Text>
            <Text style={styles.otherFamily}>{guide.family}</Text>
            {guide.steps.slice(0, 3).map(step => (
              <Text key={step} style={styles.otherStep}>
                • {step}
              </Text>
            ))}
          </View>
        ))}
      </Panel>

      <Panel title="Why this matters" right="HONEST LIMITS">
        <Text style={styles.bodyText}>
          Android 12+ can refuse background foreground-service starts, and
          Android 15 blocks some service types from boot. QuickRecharge uses the
          specialUse foreground service type, restarts after reboot/update
          where allowed, and exposes a manual restart here.
        </Text>
        <Text style={styles.bodyText}>
          Reboot/update recovery and auto-start at 30% were verified on Itel
          A673L / Android 15. Aggressive battery managers on Xiaomi, Oppo,
          Vivo, Samsung and Huawei are not yet verified — they stay marked
          unverified until tested on a real phone.
        </Text>
      </Panel>
    </ScrollView>
  );
}

function Row({
  label,
  value,
  ok,
}: {
  label: string;
  value: string;
  ok?: boolean;
}) {
  return (
    <View style={styles.row}>
      <View
        style={[
          styles.rowDot,
          {backgroundColor: ok ? colors.lime : colors.orange},
        ]}
      />
      <Text style={styles.rowLabel}>{label}</Text>
      <Text
        style={[styles.rowValue, {color: ok ? colors.textSoft : colors.orange}]}
        numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingBottom: 46,
  },
  lead: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 18,
  },
  leadKicker: {
    ...type.micro,
    color: colors.orange,
    marginBottom: 8,
  },
  leadTitle: {
    fontSize: 21,
    lineHeight: 27,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.4,
  },
  leadBody: {
    ...type.body,
    marginTop: 10,
    fontSize: 13,
    lineHeight: 19,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  rowDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    marginRight: 9,
  },
  rowLabel: {
    flex: 1,
    fontSize: 12,
    color: colors.muted,
  },
  rowValue: {
    fontFamily: mono,
    fontSize: 10.5,
    letterSpacing: 0.4,
    maxWidth: '55%',
    textAlign: 'right',
  },
  help: {
    ...type.small,
    fontSize: 11.5,
    lineHeight: 17,
    color: colors.muted,
    marginTop: 12,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },
  brandTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  brandFamily: {
    ...type.micro,
    fontSize: 8.5,
    color: colors.faint,
    marginTop: 3,
    marginBottom: 14,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  stepNumber: {
    fontFamily: mono,
    fontSize: 10,
    color: colors.lime,
    width: 28,
    marginTop: 2,
  },
  stepText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    color: colors.textSoft,
  },
  otherBlock: {
    paddingBottom: 12,
    marginBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  otherLast: {
    paddingBottom: 0,
    marginBottom: 0,
    borderBottomWidth: 0,
  },
  otherTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
  },
  otherFamily: {
    fontFamily: mono,
    fontSize: 9.5,
    color: colors.faint,
    marginTop: 2,
    marginBottom: 6,
  },
  otherStep: {
    fontSize: 11.5,
    lineHeight: 17,
    color: colors.muted,
  },
  bodyText: {
    ...type.small,
    fontSize: 11.5,
    lineHeight: 17,
    color: colors.textSoft,
    marginBottom: 10,
  },
});
