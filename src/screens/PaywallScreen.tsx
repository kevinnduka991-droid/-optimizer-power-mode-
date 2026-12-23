import React from 'react';
import {ScrollView, StyleSheet, Text, View} from 'react-native';
import {Header, Pill} from '../components/Header';
import {Panel} from '../components/Panel';
import {PrimaryButton} from '../components/PrimaryButton';
import {colors, mono, radius, type} from '../theme';
import type {LicenseState} from '../types';

interface Props {
  license: LicenseState | null;
  busy: boolean;
  canDismiss: boolean;
  onBack: () => void;
  onPurchase: () => void;
  onRestore: () => void;
}

const BENEFITS = [
  ['01', 'Automatic at 30%', 'Power Mode starts itself when the battery reaches 30% — never above.'],
  ['02', 'Every app governed', 'No allow list and no six-app cap. The whole phone follows one rule.'],
  ['03', 'Recent apps open freely', 'Apps opened or allowed in the last 30 minutes open without a prompt.'],
  ['04', 'Unused apps ask first', 'Anything else shows an Allow / Keep optimised window before it can run.'],
  ['05', 'Built to last longer', 'Screen dimming, timeout control, background trimming and a 10-hour target.'],
];

export function PaywallScreen({
  license,
  busy,
  canDismiss,
  onBack,
  onPurchase,
  onRestore,
}: Props) {
  const unlocked = license?.unlocked ?? false;
  const debugBypass = license?.debugBypass ?? false;
  const connected = license?.providerConnected ?? false;
  const price = license?.priceLabel ?? null;
  const message =
    license?.message ??
    'Checking licence status. If this stays here, open Diagnostics.';

  const buyLabel = connected
    ? `Buy once${price ? ` · ${price}` : ''}`
    : 'Purchase provider not connected';
  const providerLabel =
    license?.provider === 'direct_apk'
      ? 'Direct checkout (device-bound)'
      : connected
        ? license?.provider ?? 'Connected'
        : 'Not connected';
  const canRefreshLicence =
    unlocked && license?.provider === 'direct_apk' && connected;

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}>
      <Header
        eyebrow="QuickRecharge / Licence"
        title="Unlock Power Mode"
        onBack={canDismiss ? onBack : undefined}
        right={
          <Pill
            label={unlocked ? (debugBypass ? 'Dev bypass' : 'Unlocked') : 'Locked'}
            color={unlocked ? colors.lime : colors.orange}
          />
        }
      />

      <View style={styles.hero}>
        <Text style={styles.kicker}>ONE-TIME PURCHASE</Text>
        <Text style={styles.headline}>
          Pay once.{'\n'}
          <Text style={{color: colors.lime}}>Keep it.</Text>
        </Text>
        <Text style={styles.lead}>
          No subscription. No ads. No app account. Once checkout is connected,
          one payment unlocks Power Mode on this install. The licence is bound
          to this phone's secure device key, so reinstalling or downloading the
          APK again stays locked and needs its own licence.
        </Text>
      </View>

      <Panel title="What you get" right="FULL POWER MODE" accent={colors.lime}>
        {BENEFITS.map(([number, title, body]) => (
          <View key={number} style={styles.benefit}>
            <Text style={styles.benefitNumber}>{number}</Text>
            <View style={styles.benefitText}>
              <Text style={styles.benefitTitle}>{title}</Text>
              <Text style={styles.benefitBody}>{body}</Text>
            </View>
          </View>
        ))}
      </Panel>

      <Panel
        title="Licence status"
        right={unlocked ? 'ACTIVE' : 'NOT UNLOCKED'}
        accent={unlocked ? colors.lime : colors.orange}>
        {debugBypass ? (
          <View style={styles.noticeBox}>
            <Text style={styles.noticeTitle}>Developer build</Text>
            <Text style={styles.noticeBody}>
              Debug builds bypass the licence gate so power control, prompts and
              auto-start can be tested. Release builds stay locked until a real payment
              provider verifies a purchase.
            </Text>
          </View>
        ) : unlocked ? (
          <View style={styles.noticeBox}>
            <Text style={styles.noticeTitle}>Active on this device</Text>
            <Text style={styles.noticeBody}>{message}</Text>
          </View>
        ) : (
          <View style={[styles.noticeBox, styles.noticeBoxWarn]}>
            <Text style={[styles.noticeTitle, {color: colors.orangeSoft}]}>
              {connected
                ? 'Licence not active on this install'
                : 'Payments are not connected yet'}
            </Text>
            <Text style={styles.noticeBody}>{message}</Text>
          </View>
        )}

        <View style={styles.metaRow}>
          <Text style={styles.metaLabel}>PRICE</Text>
          <Text style={styles.metaValue}>
            {price ??
              (connected ? 'Shown in secure checkout' : 'Not set')}
          </Text>
        </View>
        <View style={styles.metaRow}>
          <Text style={styles.metaLabel}>PROVIDER</Text>
          <Text style={styles.metaValue}>{providerLabel}</Text>
        </View>

        <View style={styles.actions}>
          <PrimaryButton
            label={buyLabel}
            onPress={onPurchase}
            disabled={!connected || unlocked}
            loading={busy}
          />
          <PrimaryButton
            label={
              unlocked
                ? canRefreshLicence
                  ? 'Refresh licence'
                  : 'Licence active'
                : 'Restore purchase'
            }
            variant="dark"
            small
            onPress={onRestore}
            disabled={busy || (unlocked && !canRefreshLicence)}
            style={{marginTop: 9}}
          />
        </View>
      </Panel>

      <Panel title="How licensing works" right="HONEST LIMIT">
        <Text style={styles.honestBody}>
          The direct-APK route uses a web checkout and a licence backend. After
          the payment provider confirms payment by signed webhook, the server
          signs a one-time licence token bound to this install's Android
          Keystore key. The app verifies that signature offline before
          unlocking. Reinstalling removes the device key, so a fresh download
          needs its own licence — no app account is created. If this build has
          no licence backend and signing key configured, nothing is charged
          and release builds stay locked.
        </Text>
        <Text style={styles.honestSmall}>
          Client-side checks can be tampered with on a rooted phone. Real
          protection comes from the backend issuing tokens only to the device
          key that paid. Refunds and revocations are checked on Restore
          purchase; an offline token does not expire by itself.
        </Text>
      </Panel>

      <Text style={styles.footer}>
        QuickRecharge never records app names in diagnostics or cloud sync.
        Licence checks carry only the device public key and purchase status,
        never app usage.
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingBottom: 44,
  },
  hero: {
    paddingHorizontal: 20,
    paddingTop: 6,
    paddingBottom: 22,
  },
  kicker: {
    ...type.micro,
    color: colors.orange,
    marginBottom: 10,
  },
  headline: {
    ...type.h1,
    fontSize: 40,
    lineHeight: 43,
    letterSpacing: -1.4,
  },
  lead: {
    ...type.body,
    fontSize: 14,
    lineHeight: 21,
    marginTop: 14,
    maxWidth: 350,
  },
  benefit: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  benefitNumber: {
    fontFamily: mono,
    fontSize: 10,
    color: colors.lime,
    width: 28,
    marginTop: 3,
    letterSpacing: 0.8,
  },
  benefitText: {
    flex: 1,
  },
  benefitTitle: {
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '700',
    color: colors.text,
  },
  benefitBody: {
    fontSize: 12,
    lineHeight: 17,
    color: colors.muted,
    marginTop: 2,
  },
  noticeBox: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: `${colors.lime}44`,
    backgroundColor: `${colors.lime}0B`,
    paddingHorizontal: 13,
    paddingVertical: 12,
    marginBottom: 12,
  },
  noticeBoxWarn: {
    borderColor: `${colors.orange}55`,
    backgroundColor: `${colors.orange}0D`,
  },
  noticeTitle: {
    fontFamily: mono,
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: colors.lime,
    textTransform: 'uppercase',
    marginBottom: 5,
  },
  noticeBody: {
    ...type.small,
    fontSize: 12,
    lineHeight: 18,
    color: colors.textSoft,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  metaLabel: {
    ...type.micro,
    fontSize: 9,
    color: colors.faint,
  },
  metaValue: {
    fontFamily: mono,
    fontSize: 10.5,
    color: colors.textSoft,
    letterSpacing: 0.4,
  },
  actions: {
    marginTop: 16,
  },
  honestBody: {
    ...type.small,
    fontSize: 12,
    lineHeight: 18,
    color: colors.textSoft,
  },
  honestSmall: {
    ...type.small,
    fontSize: 11,
    lineHeight: 16,
    color: colors.faint,
    marginTop: 10,
  },
  footer: {
    ...type.small,
    fontSize: 11,
    lineHeight: 17,
    color: colors.faint,
    textAlign: 'center',
    paddingHorizontal: 26,
    marginTop: 20,
  },
});
