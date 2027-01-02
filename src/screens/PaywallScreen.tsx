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
  ['02', 'Every app governed', 'No allow list and no six-app limit. Safe mode keeps every app usable without accessibility.'],
  ['03', 'Optional strict prompts', 'If you turn on strict mode, apps used in the last 30 minutes open freely and unused ones ask first.'],
  ['04', 'Built to last longer', 'Screen dimming, timeout control, background trimming and a 10-hour target.'],
  ['05', 'No ads after you buy', 'During the free trial one fullscreen ad can show after a session. Buying removes ads.'],
];

function formatDate(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) {
    return '—';
  }
  const date = new Date(ms);
  const months = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  return `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}`;
}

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
  const entitlementValid = license?.entitlementValid ?? false;
  const trialActive = license?.trialActive ?? false;
  const trialExpired = license?.trialExpired ?? false;
  const paymentsOpen = license?.paymentsOpen ?? false;
  const connected = paymentsOpen && (license?.providerConnected ?? false);
  const price = paymentsOpen ? license?.priceLabel ?? null : null;
  const daysLeft = license?.trialDaysLeft ?? 0;
  const trialEndsAt = license?.trialEndsAt ?? 0;
  const message =
    license?.message ??
    'Checking trial and licence status. If this stays here, open Diagnostics.';

  const trialOnly = !debugBypass && !entitlementValid && trialActive;

  const kicker = debugBypass
    ? 'DEVELOPER BUILD'
    : entitlementValid
      ? 'LICENCE ACTIVE'
      : trialActive
        ? '30-DAY FREE TRIAL'
        : paymentsOpen
          ? 'ONE-TIME PURCHASE'
          : 'TRIAL ENDED';

  const headline = debugBypass
    ? 'Developer\nbuild.'
    : entitlementValid
      ? 'Licence active.\nPower Mode ready.'
      : trialActive
        ? 'Free for\n30 days.'
        : 'Trial ended.\nBuy once to go on.';

  const pillLabel = debugBypass
    ? 'Dev bypass'
    : entitlementValid
      ? 'Licensed'
      : trialActive
        ? 'Trial'
        : 'Locked';

  const buyLabel = connected
    ? `Buy once${price ? ` · ${price}` : ''}`
    : 'Google Play is not available';
  const providerLabel =
    license?.provider === 'direct_apk'
      ? 'Direct checkout (device-bound)'
      : connected
        ? 'Google Play'
        : 'Google Play · not connected';
  const canRefreshLicence =
    entitlementValid && license?.provider === 'direct_apk' && connected;

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}>
      <Header
        eyebrow="QuickRecharge / Trial & licence"
        title="Trial & licence"
        onBack={canDismiss ? onBack : undefined}
        right={
          <Pill
            label={pillLabel}
            color={unlocked ? colors.lime : colors.orange}
          />
        }
      />

      <View style={styles.hero}>
        <Text style={styles.kicker}>{kicker}</Text>
        <Text style={styles.headline}>
          {headline.split('\n')[0]}
          {'\n'}
          <Text style={{color: unlocked ? colors.lime : colors.orange}}>
            {headline.split('\n')[1]}
          </Text>
        </Text>
        <Text style={styles.lead}>
          {debugBypass
            ? 'Debug and standalone test builds bypass the trial and licence gate so Power Mode, auto-start and ads can be tested.'
            : entitlementValid
              ? 'Your one-time purchase is active. Power Mode is unlocked.'
              : trialActive
                ? `Your free 30-day trial is active with ${daysLeft} ${
                    daysLeft === 1 ? 'day' : 'days'
                  } left. Nothing is charged during the trial. You can buy it once at any time; there is no subscription.`
                : 'Your 30-day free trial has ended and nothing was charged. Buy QuickRecharge once to keep using Power Mode. There is no subscription.'}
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
        title="Trial & licence status"
        right={
          debugBypass
            ? 'BYPASSED'
            : entitlementValid
              ? 'ACTIVE'
              : trialOnly
                ? 'TRIAL ACTIVE'
                : 'LOCKED'
        }
        accent={unlocked ? colors.lime : colors.orange}>
        {debugBypass ? (
          <View style={styles.noticeBox}>
            <Text style={styles.noticeTitle}>Developer build</Text>
            <Text style={styles.noticeBody}>{message}</Text>
          </View>
        ) : entitlementValid ? (
          <View style={styles.noticeBox}>
            <Text style={styles.noticeTitle}>Licence verified</Text>
            <Text style={styles.noticeBody}>{message}</Text>
          </View>
        ) : trialActive ? (
          <View style={styles.noticeBox}>
            <Text style={styles.noticeTitle}>Free trial active</Text>
            <Text style={styles.noticeBody}>{message}</Text>
          </View>
        ) : (
          <View style={[styles.noticeBox, styles.noticeBoxWarn]}>
            <Text style={[styles.noticeTitle, {color: colors.orangeSoft}]}>
              {trialExpired ? 'Free trial ended' : 'Not unlocked'}
            </Text>
            <Text style={styles.noticeBody}>{message}</Text>
          </View>
        )}

        {!debugBypass ? (
          <>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>TRIAL</Text>
              <Text style={styles.metaValue}>
                {trialActive
                  ? `${daysLeft} ${daysLeft === 1 ? 'DAY' : 'DAYS'} LEFT`
                  : trialExpired
                    ? 'ENDED'
                    : '—'}
              </Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>TRIAL ENDS</Text>
              <Text style={styles.metaValue}>
                {trialEndsAt > 0 ? formatDate(trialEndsAt).toUpperCase() : '—'}
              </Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>PAYMENTS</Text>
              <Text style={styles.metaValue}>
                {paymentsOpen ? 'OPEN' : 'NOT OPEN YET'}
              </Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>PRICE</Text>
              <Text style={styles.metaValue}>
                {price ?? (paymentsOpen ? 'Shown by Google Play' : 'Not set yet')}
              </Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.metaLabel}>CHECKOUT</Text>
              <Text style={styles.metaValue}>{providerLabel}</Text>
            </View>
          </>
        ) : null}

        <View style={styles.actions}>
          {paymentsOpen ? (
            <>
              <PrimaryButton
                label={buyLabel}
                onPress={onPurchase}
                disabled={!connected || debugBypass || entitlementValid}
                loading={busy}
              />
              <PrimaryButton
                label={
                  entitlementValid
                    ? canRefreshLicence
                      ? 'Refresh licence'
                      : 'Licence active'
                    : 'Restore purchase'
                }
                variant="dark"
                small
                onPress={onRestore}
                disabled={busy || (entitlementValid && !canRefreshLicence)}
                style={{marginTop: 9}}
              />
            </>
          ) : (
            <>
              <PrimaryButton
                label="Payments are not open yet"
                onPress={onPurchase}
                disabled
              />
              <Text style={styles.paymentNote}>
                Checkout is switched off in this build, so there is no way to
                charge you.
              </Text>
            </>
          )}
        </View>
      </Panel>

      <Panel title="How the trial works" right="HONEST LIMIT">
        <Text style={styles.honestBody}>
          The 30-day free trial starts the first time QuickRecharge launches
          and is stored on this phone. Delete my data keeps the start timestamp
          so it cannot reset the trial. When the trial ends, Power Mode and the
          30% watcher stop until you buy QuickRecharge. Clearing app data or
          reinstalling resets local trial state because there is no app
          account.
        </Text>
        <Text style={styles.honestSmall}>
          Google Play takes the payment and shows the price for your country.
          QuickRecharge never sees your card or bank details. The purchase
          stays on your Google account: on a new phone, sign in with the same
          account and tap Restore purchase.
        </Text>
      </Panel>

      <Panel title="Fullscreen ads" right="SPONSORS + GOOGLE ADMOB">
        <Text style={styles.honestBody}>
          Ads show only during the free trial and stop once you buy. The ad is either a sponsor of QuickRecharge or a Google AdMob ad.
          Sponsor ads are marked Sponsored and come from our own server; only
          total views and taps are counted, never who you are.{' '}
          If no sponsor ad is live when you end a session in the app, QuickRecharge loads one fullscreen
          ad from Google AdMob and shows it after you close the session summary.
          If the ad is not ready, it is skipped. QuickRecharge never opens itself
          to show an ad, and no ad is requested after the trial ends while the
          app is locked. Google AdMob and its partners may collect device identifiers,
          IP address, ad interactions and diagnostic data to serve and measure
          ads under Google’s policies. QuickRecharge never sends your app list,
          recent-use timestamps or screen content to the ad SDK.
        </Text>
        <Text style={styles.honestSmall}>
          Debug and standalone test builds request Google’s test ad unit;
          release builds use the QuickRecharge AdMob unit. Ads are never shown
          while the app is locked after the trial ends.
        </Text>
      </Panel>

      <Text style={styles.footer}>
        QuickRecharge never records app names in diagnostics or cloud sync.
        Licence checks and ad requests never include your app usage.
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
    gap: 10,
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
    flexShrink: 1,
    textAlign: 'right',
  },
  actions: {
    marginTop: 16,
  },
  paymentNote: {
    ...type.small,
    fontSize: 11,
    lineHeight: 17,
    color: colors.faint,
    marginTop: 10,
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
