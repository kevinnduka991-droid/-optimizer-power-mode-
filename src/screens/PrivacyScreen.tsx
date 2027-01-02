import React from 'react';
import {Alert, ScrollView, StyleSheet, Text, View} from 'react-native';
import {Header, Pill} from '../components/Header';
import {Panel} from '../components/Panel';
import {PrimaryButton} from '../components/PrimaryButton';
import {isCloudConfigured} from '../config';
import {colors, mono, type} from '../theme';
import type {SyncState} from '../sync/SyncClient';
import type {
  CrashRecord,
  DiagnosticEntry,
  OptimizerStatus,
} from '../types';

interface Props {
  status: OptimizerStatus | null;
  diagnostics: DiagnosticEntry[];
  crashes: CrashRecord[];
  syncState: SyncState | null;
  deleting: boolean;
  onBack: () => void;
  onDelete: () => Promise<void>;
}

export function PrivacyScreen({
  status,
  diagnostics,
  crashes,
  syncState,
  deleting,
  onBack,
  onDelete,
}: Props) {
  const cloud = isCloudConfigured();

  const confirmDelete = () => {
    Alert.alert(
      'Delete my data?',
      'This stops Power Mode, restores your brightness and timeout, resets strict app blocking to safe mode, then removes stored timestamps, sessions, battery samples, diagnostics, crash records and local sync state. Your purchase entitlement is kept, and so is the trial start date. This cannot be undone.',
      [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void onDelete();
          },
        },
      ],
    );
  };

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}>
      <Header
        eyebrow="Your data"
        title="Privacy & data"
        onBack={onBack}
        right={<Pill label={cloud ? 'Cloud configured' : 'Local only'} />}
      />

      <View style={styles.lead}>
        <Text style={styles.leadKicker}>COUNTS AND EVENTS ONLY</Text>
        <Text style={styles.leadTitle}>
          QuickRecharge never collects app names, screen content or keystrokes.
        </Text>
        <Text style={styles.leadBody}>
          Safe mode only needs the battery level and whether the session is
          running. Watching app launches is optional strict mode and only
          happens if you turn it on and grant accessibility. Google AdMob serves
          a fullscreen ad after a session. Everything below is written
          in plain words.
        </Text>
      </View>

      <Panel title="Stored on this phone" right="PRIVATE TO THE APP">
        <Fact
          label="Recent-use timestamps"
          value={`${status?.recentAppCount ?? 0} app${status?.recentAppCount === 1 ? '' : 's'} in the last 30 min`}
          body="Recorded locally only while Android accessibility is enabled for optional strict mode; safe mode stores none. Package names stay inside this app's private storage, kept for 7 days and capped at 300 entries. They are never logged or uploaded."
        />
        <Fact
          label="Session and battery readings"
          value="Up to 500 samples"
          body="Session start/end, battery levels, target length and counts. Battery samples are taken about once a minute while a session is active."
        />
        <Fact
          label="Diagnostics"
          value={`${diagnostics.length} of 200 events`}
          body="Event names and counts only: start/end, prompts, settings restored, sync outcome. No app names or screen text."
        />
        <Fact
          label="Crash records"
          value={`${crashes.length} of 5 kept`}
          body="The full crash text stays on this phone so you can copy it. Crash upload is off unless you switch it on."
        />
        <Fact
          label="Trial & licence"
          value="Kept on Delete my data"
          body="The first-launch timestamp starts the 30-day free trial; keeping it means Delete my data cannot reset the trial. A previously verified device-bound licence is also kept as proof of payment. No payment checkout is open in this build."
          last
        />
      </Panel>

      <Panel
        title="What leaves the phone"
        right={cloud ? (syncState?.ready ? 'CLOUD ON' : 'NOT SIGNED IN') : 'NOTHING'}>
        {cloud ? (
          <Text style={styles.bodyText}>
            Cloud sync is configured. When you send a log (or switch crash
            reports on), QuickRecharge uploads the device brand, model and Android
            version, session timings and levels, battery readings, diagnostic
            event names/counts and crash class names using an anonymous
            sign-in with no name, email or account profile. Rows stay until you
            use Delete my data. Nothing is uploaded automatically from this
            screen while you are not sending a log. Separately, when you end a session
            the Google Mobile Ads SDK connects to Google to
            request the fullscreen ad described below.
          </Text>
        ) : (
          <Text style={styles.bodyText}>
            This build has no cloud-sync backend configured, so diagnostics and
            crash records are not uploaded. “Send log” opens your phone’s share
            sheet and you choose where it goes. When you end a session the
            Google Mobile Ads SDK connects to Google to request the fullscreen ad
            described below; it never receives your app usage.
          </Text>
        )}
        <Text style={styles.footnote}>
          {cloud
            ? 'Delete my data also asks this install’s cloud rows to be removed; offline it tells you a retry is needed.'
            : 'When cloud sync is connected later, this screen will show exactly what is sent and how long it is kept.'}
        </Text>
      </Panel>

      <Panel title="Fullscreen ads" right="SPONSORS + GOOGLE ADMOB">
        <Text style={styles.bodyText}>
          Ads show only during the free trial and stop once you buy. When you
          end a session, one fullscreen ad can show after you close the summary. Sponsor ads are marked Sponsored and
          come from our own server: no device ID is sent, and only total views
          and taps are counted. If no sponsor ad is live, QuickRecharge loads
          one ad from Google AdMob.
          If the ad is not ready, it is skipped. QuickRecharge never opens itself
          to show an ad, and no ad is requested after the trial ends while the
          app is locked. The Google Mobile Ads SDK may collect
          and send to Google: your device’s IP address, advertising ID and App
          Set ID, ad interactions (impressions, clicks, dismissals), and
          diagnostic or performance information. Google uses this to deliver,
          measure and protect ads under its own privacy policy. QuickRecharge
          does not send your app list, recent-use timestamps, battery readings
          or screen content to the ad SDK. Debug and test builds request
          Google’s test ad unit; release builds use the QuickRecharge AdMob
          unit.
        </Text>
      </Panel>

      <Panel
        title="Crash reports"
        right={status?.crashReportsOptIn ? 'ON' : 'OFF'}>
        <Text style={styles.bodyText}>
          Off by default. When on, crash types (for example
          “IllegalStateException”) are recorded as count-only diagnostic
          events. If cloud sync is configured, switching this on queues those
          events for upload; full stack traces and messages never leave the
          phone.
        </Text>
      </Panel>

      <Panel title="Delete my data" accent={colors.orange}>
        <Text style={styles.bodyText}>
          Ends any running session, restores your own brightness and screen
          timeout, resets strict app blocking to safe mode, then erases the
          recent-use timestamps, battery samples, diagnostics, crash records
          and local sync queue. The watcher stays paused until you start Power
          Mode or tap Restart watcher. Your purchase entitlement is kept and
          the trial start date is kept so the 30-day trial cannot be reset.
        </Text>
        <PrimaryButton
          label={deleting ? 'Deleting…' : 'Delete my data'}
          variant="orange"
          loading={deleting}
          onPress={confirmDelete}
          style={{marginTop: 14}}
        />
        <Text style={styles.footnote}>
          This is the same data the app can ever hold. Nothing is hidden in
          another profile; Android cloud backup is disabled for QuickRecharge.
        </Text>
      </Panel>

      <Text style={styles.bottomNote}>
        Plain-language summary of the project privacy policy. No app accounts.
        Google AdMob is the only third-party advertising SDK; there are no
        analytics or other third-party trackers.
      </Text>
    </ScrollView>
  );
}

function Fact({
  label,
  value,
  body,
  last,
}: {
  label: string;
  value: string;
  body: string;
  last?: boolean;
}) {
  return (
    <View style={[styles.fact, last && styles.factLast]}>
      <View style={styles.factTop}>
        <Text style={styles.factLabel}>{label}</Text>
        <Text style={styles.factValue}>{value}</Text>
      </View>
      <Text style={styles.factBody}>{body}</Text>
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
    color: colors.lime,
    marginBottom: 8,
  },
  leadTitle: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    color: colors.text,
    letterSpacing: -0.5,
  },
  leadBody: {
    ...type.body,
    marginTop: 10,
    fontSize: 13,
    lineHeight: 19,
  },
  bodyText: {
    ...type.small,
    fontSize: 12,
    lineHeight: 18,
    color: colors.textSoft,
  },
  footnote: {
    ...type.small,
    fontSize: 10.5,
    lineHeight: 16,
    color: colors.faint,
    marginTop: 10,
  },
  fact: {
    paddingBottom: 12,
    marginBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  factLast: {
    paddingBottom: 0,
    marginBottom: 0,
    borderBottomWidth: 0,
  },
  factTop: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 4,
  },
  factLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.text,
    flexShrink: 1,
  },
  factValue: {
    fontFamily: mono,
    fontSize: 10,
    color: colors.lime,
    textAlign: 'right',
    flexShrink: 1,
  },
  factBody: {
    ...type.small,
    fontSize: 11.5,
    lineHeight: 17,
    color: colors.muted,
  },
  bottomNote: {
    ...type.small,
    fontSize: 10.5,
    color: colors.faint,
    textAlign: 'center',
    lineHeight: 16,
    paddingHorizontal: 26,
    marginTop: 8,
  },
});
