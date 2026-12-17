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
import {PickerScreen} from './screens/PickerScreen';
import {SetupGuide} from './screens/SetupGuide';
import {SetupScreen} from './screens/SetupScreen';
import {SummaryScreen} from './screens/SummaryScreen';
import {colors} from './theme';
import {useOptimizer} from './useOptimizer';

export default function App() {
  const api = useOptimizer();
  const {
    screen,
    status,
    apps,
    selected,
    samples,
    diagnostics,
    syncState,
    device,
    summary,
    error,
    notice,
    starting,
    ending,
    setScreen,
    refresh,
    toggleApp,
    requestPermission,
    openAppInfo,
    openNotificationSettings,
    dismissGuide,
    start,
    end,
    openDiagnostics,
    closeDiagnostics,
    sendLog,
    clearLog,
    retrySync,
    finishSummary,
    dismissNotice,
  } = api;

  const handleBack = useCallback(() => {
    if (screen === 'picker') {
      setScreen('setup');
      return true;
    }
    if (screen === 'diagnostics') {
      closeDiagnostics();
      return true;
    }
    if (screen === 'summary') {
      finishSummary();
      return true;
    }
    return false;
  }, [closeDiagnostics, finishSummary, screen, setScreen]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', handleBack);
    return () => sub.remove();
  }, [handleBack]);

  let body: React.ReactNode;
  if (screen === 'unsupported') {
    body = <UnsupportedScreen onRetry={() => void refresh()} />;
  } else if (screen === 'boot') {
    body = <BootScreen />;
  } else if (screen === 'picker') {
    body = (
      <PickerScreen
        apps={apps}
        selected={selected}
        accessibilityOn={status?.permissions.accessibility ?? false}
        starting={starting}
        onToggle={pkg => void toggleApp(pkg)}
        onBack={() => setScreen('setup')}
        onStart={() => void start()}
      />
    );
  } else if (screen === 'active' && status?.active) {
    body = (
      <ActiveScreen
        status={status}
        samples={samples}
        apps={apps}
        selected={selected}
        ending={ending}
        onEnd={() => void end()}
        onDiagnostics={openDiagnostics}
        onFixBlocker={() => void requestPermission('accessibility')}
        onFixWriteSettings={() => void requestPermission('writeSettings')}
        onFixBattery={() => void requestPermission('battery')}
      />
    );
  } else if (screen === 'guide') {
    body = (
      <SetupGuide
        status={status}
        selectedCount={selected.length}
        onPermission={kind => void requestPermission(kind)}
        onOpenAppInfo={() => void openAppInfo()}
        onOpenNotificationSettings={() => void openNotificationSettings()}
        onContinue={() => setScreen(selected.length > 0 ? 'setup' : 'picker')}
        onSkipLimited={() => void dismissGuide()}
        onDiagnostics={openDiagnostics}
      />
    );
  } else if (screen === 'diagnostics') {
    body = (
      <DiagnosticsScreen
        status={status}
        diagnostics={diagnostics}
        syncState={syncState}
        device={device}
        onBack={closeDiagnostics}
        onSend={sendLog}
        onClear={clearLog}
        onRetrySync={retrySync}
      />
    );
  } else if (screen === 'summary' && summary) {
    body = <SummaryScreen summary={summary} onDone={finishSummary} />;
  } else {
    body = (
      <SetupScreen
        status={status}
        selected={selected}
        apps={apps}
        starting={starting}
        onPick={() => setScreen('picker')}
        onStart={() => void start()}
        onDiagnostics={openDiagnostics}
        onOpenGuide={() => setScreen('guide')}
      />
    );
  }

  const topInset =
    Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0;

  return (
    <SafeAreaView style={[styles.root, {paddingTop: topInset}]}>
      <StatusBar
        translucent={false}
        barStyle="light-content"
        backgroundColor={colors.bg}
      />
      <View style={styles.content}>{body}</View>
      {error || notice ? (
        <View style={[styles.bannerHost, {top: topInset + 8}]} pointerEvents="box-none">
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
    top: 62,
    zIndex: 20,
  },
});
