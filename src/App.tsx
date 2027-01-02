import React, {useCallback, useEffect} from 'react';
import {
  BackHandler,
  Platform,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  View,
} from 'react-native';
import {Banner} from './components/Banner';
import {ActiveScreen} from './screens/ActiveScreen';
import {BootScreen, UnsupportedScreen} from './screens/BootScreen';
import {DiagnosticsScreen} from './screens/DiagnosticsScreen';
import {ResilienceScreen} from './screens/ResilienceScreen';
import {PaywallScreen} from './screens/PaywallScreen';
import {PrivacyScreen} from './screens/PrivacyScreen';
import {SetupGuide} from './screens/SetupGuide';
import {SetupScreen} from './screens/SetupScreen';
import {SponsorScreen} from './screens/SponsorScreen';
import {SummaryScreen} from './screens/SummaryScreen';
import {colors} from './theme';
import {useOptimizer} from './useOptimizer';

export default function App() {
  const api = useOptimizer();
  const {
    screen,
    status,
    license,
    samples,
    diagnostics,
    crashes,
    syncState,
    device,
    summary,
    error,
    notice,
    starting,
    ending,
    licenseBusy,
    deleting,
    restartingWatcher,
    setScreen,
    refresh,
    requestPermission,
    openAppInfo,
    openNotificationSettings,
    dismissGuide,
    start,
    end,
    openDiagnostics,
    closeDiagnostics,
    openPrivacy,
    closePrivacy,
    openResilience,
    closeResilience,
    restartWatcher,
    setStrictMode,
    pauseBlocker,
    openBatterySaver,
    deleteMyData,
    setCrashReportsOptIn,
    sendLog,
    clearLog,
    retrySync,
    sponsor,
    finishSummary,
    closeSponsor,
    dismissNotice,
    openPaywall,
    closePaywall,
    beginPurchase,
    restorePurchase,
  } = api;

  const handleBack = useCallback(() => {
    if (screen === 'paywall') {
      if (license?.unlocked) {
        closePaywall();
        return true;
      }
      return false;
    }
    if (screen === 'privacy') {
      closePrivacy();
      return true;
    }
    if (screen === 'resilience') {
      closeResilience();
      return true;
    }
    if (screen === 'diagnostics') {
      closeDiagnostics();
      return true;
    }
    if (screen === 'sponsor') {
      closeSponsor();
      return true;
    }
    if (screen === 'summary') {
      finishSummary();
      return true;
    }
    return false;
  }, [
    closeDiagnostics,
    closePaywall,
    closePrivacy,
    closeResilience,
    closeSponsor,
    finishSummary,
    license?.unlocked,
    screen,
  ]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', handleBack);
    return () => sub.remove();
  }, [handleBack]);

  let body: React.ReactNode;
  if (screen === 'unsupported') {
    body = <UnsupportedScreen onRetry={() => void refresh()} />;
  } else if (screen === 'boot') {
    body = <BootScreen />;
  } else if (screen === 'paywall') {
    body = (
      <PaywallScreen
        license={license}
        busy={licenseBusy}
        canDismiss={Boolean(license?.unlocked)}
        onBack={closePaywall}
        onPurchase={() => void beginPurchase()}
        onRestore={() => void restorePurchase()}
      />
    );
  } else if (screen === 'active' && status?.active) {
    body = (
      <ActiveScreen
        status={status}
        samples={samples}
        ending={ending}
        onEnd={() => void end()}
        onDiagnostics={openDiagnostics}
        onFixBlocker={() => void requestPermission('accessibility')}
        onFixWriteSettings={() => void requestPermission('writeSettings')}
        onFixBattery={() => void requestPermission('battery')}
        onPauseBlocker={minutes => void pauseBlocker(minutes)}
        onOpenBatterySaver={() => void openBatterySaver()}
      />
    );
  } else if (screen === 'guide') {
    body = (
      <SetupGuide
        status={status}
        onPermission={kind => void requestPermission(kind)}
        onOpenAppInfo={() => void openAppInfo()}
        onOpenNotificationSettings={() => void openNotificationSettings()}
        onContinue={() => setScreen('setup')}
        onSkipLimited={() => void dismissGuide()}
        onDiagnostics={openDiagnostics}
        onOpenPrivacy={openPrivacy}
        onOpenResilience={openResilience}
        onSetStrictMode={enabled => void setStrictMode(enabled)}
        onOpenBatterySaver={() => void openBatterySaver()}
      />
    );
  } else if (screen === 'privacy') {
    body = (
      <PrivacyScreen
        status={status}
        diagnostics={diagnostics}
        crashes={crashes}
        syncState={syncState}
        deleting={deleting}
        onBack={closePrivacy}
        onDelete={deleteMyData}
      />
    );
  } else if (screen === 'resilience') {
    body = (
      <ResilienceScreen
        status={status}
        device={device}
        license={license}
        restarting={restartingWatcher}
        onBack={closeResilience}
        onOpenAppInfo={() => void openAppInfo()}
        onOpenBatterySettings={() => void requestPermission('battery')}
        onRestartWatcher={() => void restartWatcher()}
      />
    );
  } else if (screen === 'diagnostics') {
    body = (
      <DiagnosticsScreen
        status={status}
        diagnostics={diagnostics}
        crashes={crashes}
        syncState={syncState}
        device={device}
        license={license}
        onBack={closeDiagnostics}
        onSend={sendLog}
        onClear={clearLog}
        onRetrySync={retrySync}
        onOpenPrivacy={openPrivacy}
        onOpenResilience={openResilience}
        onRestartWatcher={restartWatcher}
        onSetCrashOptIn={setCrashReportsOptIn}
      />
    );
  } else if (screen === 'sponsor' && sponsor) {
    body = <SponsorScreen ad={sponsor} onClose={closeSponsor} />;
  } else if (screen === 'summary' && summary) {
    body = <SummaryScreen summary={summary} onDone={finishSummary} />;
  } else {
    body = (
      <SetupScreen
        status={status}
        license={license}
        starting={starting}
        onStart={() => void start()}
        onDiagnostics={openDiagnostics}
        onOpenGuide={() => setScreen('guide')}
        onOpenPaywall={openPaywall}
        onOpenPrivacy={openPrivacy}
        onOpenResilience={openResilience}
        onSetStrictMode={enabled => void setStrictMode(enabled)}
        onPauseBlocker={minutes => void pauseBlocker(minutes)}
        onOpenBatterySaver={() => void openBatterySaver()}
      />
    );
  }

  return (
    <SafeAreaView style={styles.root}>
      <StatusBar
        translucent={false}
        barStyle="light-content"
        backgroundColor={colors.bg}
      />
      <View style={styles.content}>{body}</View>
      {error || notice ? (
        <View style={styles.bannerHost} pointerEvents="box-none">
          {error ? (
            <Banner
              message={error}
              tone="error"
              onDismiss={() => {
                dismissNotice();
                void refresh();
              }}
            />
          ) : notice ? (
            <Banner
              message={notice}
              tone="notice"
              onDismiss={dismissNotice}
            />
          ) : null}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    flex: 1,
  },
  bannerHost: {
    position: 'absolute',
    left: 14,
    right: 14,
    top: 8,
    zIndex: 20,
  },
});
