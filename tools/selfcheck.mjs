#!/usr/bin/env node
/**
 * Static consistency checks for the Optimizer project.
 *
 *   node tools/selfcheck.mjs
 *
 * This is the cheap guard against the project drifting apart: the JS bridge and
 * the Kotlin module must expose the same methods, the v8 rules (no app cap,
 * recent-use window, 30% auto-start, licence gate) must exist in the right
 * layers, the database rules the client relies on must still be in the
 * migrations, and the preview must stay offline.
 *
 * It does not compile Kotlin or run the app. Use `npm run typecheck` for the
 * TypeScript pass, and the phone test plan for the only proof that matters.
 */

import {readFileSync, existsSync, statSync} from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code, text) => (useColor ? `\u001b[${code}m${text}\u001b[0m` : text);
const lime = text => paint('38;5;154', text);
const red = text => paint('31', text);
const yellow = text => paint('33', text);
const dim = text => paint('2', text);

const results = [];
let section = '';

function heading(name) {
  section = name;
  process.stdout.write(`\n${lime('▸')} ${name}\n`);
}

function record(ok, name, detail = '', warning = false) {
  results.push({section, ok, name, warning});
  const mark = ok ? paint('32', '✓') : warning ? yellow('!') : red('×');
  process.stdout.write(`  ${mark} ${name}${detail ? ` ${dim(detail)}` : ''}\n`);
}

function check(name, fn) {
  try {
    const result = fn();
    if (result && typeof result === 'object') {
      record(Boolean(result.ok), name, result.detail ?? '', Boolean(result.warning));
    } else {
      record(Boolean(result), name);
    }
  } catch (error) {
    record(false, name, error.message);
  }
}

function read(relative) {
  return readFileSync(path.join(ROOT, relative), 'utf8');
}

function has(relative) {
  return existsSync(path.join(ROOT, relative));
}

function requireFile(name, relative) {
  check(name, () => {
    if (!has(relative)) {
      throw new Error(`${relative} is missing`);
    }
    return true;
  });
}

const JAVA = 'android/app/src/main/java/com/optimizer';
const TEST = 'android/app/src/test/java/com/optimizer';

/* ------------------------------------------------------------------ files */
heading('Project files');
[
  ['package.json', 'package.json'],
  ['React Native entry', 'index.js'],
  ['App root', 'src/App.tsx'],
  ['Paywall screen', 'src/screens/PaywallScreen.tsx'],
  ['Privacy screen', 'src/screens/PrivacyScreen.tsx'],
  ['OEM resilience screen', 'src/screens/ResilienceScreen.tsx'],
  ['Watcher health helper', 'src/health.ts'],
  ['Guided setup', 'src/screens/SetupGuide.tsx'],
  ['Privacy policy', 'PRIVACY.md'],
  ['Controller', 'src/useOptimizer.ts'],
  ['Native bridge', 'src/native/Optimizer.ts'],
  ['Sync client', 'src/sync/SyncClient.ts'],
  ['Android manifest', 'android/app/src/main/AndroidManifest.xml'],
  ['Debug manifest', 'android/app/src/debug/AndroidManifest.xml'],
  ['Debug network config', 'android/app/src/debug/res/xml/network_security_config_debug.xml'],
  ['Gradle wrapper', 'android/gradlew'],
  ['Gradle wrapper jar', 'android/gradle/wrapper/gradle-wrapper.jar'],
  ['Blocker service', `${JAVA}/blocker/BlockerService.kt`],
  ['Prompt gate', `${JAVA}/blocker/PromptGate.kt`],
  ['Prompt gate tests', `${TEST}/blocker/PromptGateTest.kt`],
  ['Strict mode policy', `${JAVA}/blocker/StrictModePolicy.kt`],
  ['Strict mode policy tests', `${TEST}/blocker/StrictModePolicyTest.kt`],
  ['Strict blocker tile', `${JAVA}/blocker/StrictBlockerTileService.kt`],
  ['App catalog', `${JAVA}/blocker/AppCatalog.kt`],
  ['Power service', `${JAVA}/power/PowerService.kt`],
  ['Auto-start controller', `${JAVA}/power/AutoStartController.kt`],
  ['Auto-start policy', `${JAVA}/power/AutoStartPolicy.kt`],
  ['Battery charging reader', `${JAVA}/power/BatteryCharging.kt`],
  ['License manager', `${JAVA}/license/LicenseManager.kt`],
  ['Trial policy', `${JAVA}/license/TrialPolicy.kt`],
  ['Trial policy tests', `${TEST}/license/TrialPolicyTest.kt`],
  ['License crypto', `${JAVA}/license/LicenseCrypto.kt`],
  ['Google Play license provider', `${JAVA}/license/PlayBillingLicenseProvider.kt`],
  ['Direct-APK license provider', `${JAVA}/license/DirectApkLicenseProvider.kt`],
  ['License crypto tests', `${TEST}/license/LicenseCryptoTest.kt`],
  ['Ads policy', `${JAVA}/ads/AdsPolicy.kt`],
  ['Ads policy tests', `${TEST}/ads/AdsPolicyTest.kt`],
  ['Ads controller', `${JAVA}/ads/AdsController.kt`],
  ['License backend', 'backend/licensing.mjs'],
  ['License backend server', 'backend/server.mjs'],
  ['License backend tests', 'backend/test/licensing.test.mjs'],
  ['License orders migration', 'supabase/migrations/004_license_orders.sql'],
  ['Boot receiver', `${JAVA}/BootReceiver.kt`],
  ['State store', `${JAVA}/Store.kt`],
  ['Power policy', `${JAVA}/power/PowerPolicy.kt`],
  ['Session clock', `${JAVA}/power/SessionClock.kt`],
  ['Power policy tests', `${TEST}/power/PowerPolicyTest.kt`],
  ['Auto-start tests', `${TEST}/power/AutoStartPolicyTest.kt`],
  ['Battery charging tests', `${TEST}/power/BatteryChargingTest.kt`],
  ['Session clock tests', `${TEST}/power/SessionClockTest.kt`],
  ['Schema', 'supabase/migrations/001_schema.sql'],
  ['Hardening migration', 'supabase/migrations/002_security_hardening.sql'],
  ['v8 migration', 'supabase/migrations/003_v8_unlimited_apps.sql'],
  ['Security checks', 'supabase/tests/security-checks.mjs'],
  ['Test plan builder', 'test-plan/build_test_plan.py'],
  ['Test plan', 'optimizer-test-plan.xlsx'],
  ['Preview', 'preview/index.html'],
  ['Setup', 'setup.js'],
  ['Source backup', 'tools/backup-source.mjs'],
  ['Daily logger', 'android/app/src/standaloneTest/java/com/optimizer/DailyLoggerService.kt'],
  ['Daily A/B control', 'tools/daily_ab.sh'],
  ['Daily report', 'tools/daily_use_report.py'],
  ['Daily protocol', 'measurements/2026-12-31/DAILY_USE_PROTOCOL.md'],
  ['Read me', 'README.md'],
].forEach(([name, file]) => requireFile(name, file));

/* ---------------------------------------------------------------- package */
heading('Package and config');
check('package.json parses and has scripts', () => {
  const pkg = JSON.parse(read('package.json'));
  const missing = ['start', 'typecheck', 'check', 'test-plan', 'security-checks', 'test:license'].filter(
    key => !pkg.scripts?.[key],
  );
  if (missing.length) {
    throw new Error(`missing scripts: ${missing.join(', ')}`);
  }
  return {ok: /^8\./.test(String(pkg.version)), detail: `v${pkg.version}`};
});

check('v8 config: 30% auto-start, 30m recent window, 10h target, no cap', () => {
  const config = read('src/config.ts');
  const num = name =>
    Number(
      (config.match(new RegExp(`export const ${name}\\s*=\\s*(\\d+)`)) || [])[1],
    );
  const target = num('TARGET_MINUTES');
  const auto = num('AUTO_START_LEVEL');
  const recent = num('RECENT_WINDOW_MINUTES');
  const maxTelemetry = num('MAX_TELEMETRY_APP_COUNT');
  const hasOldCap = /MAX_APPS/.test(config);
  return {
    ok:
      target === 600 &&
      auto === 30 &&
      recent === 30 &&
      maxTelemetry === 500 &&
      !hasOldCap,
    detail: `target=${target}, auto=${auto}, recent=${recent}, maxTelemetry=${maxTelemetry}, MAX_APPS=${hasOldCap}`,
  };
});

check('Cloud config is either a placeholder or a valid project URL', () => {
  const config = read('src/config.ts');
  const url = (config.match(/SUPABASE_URL\s*=\s*'([^']*)'/) || [])[1] || '';
  if (!url || url.includes('YOUR-PROJECT')) {
    return {ok: true, warning: true, detail: 'placeholders: cloud sync stays off'};
  }
  return {
    ok: /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url),
    detail: url,
  };
});

/* --------------------------------------------------------- native bridge */
heading('JS ↔ Kotlin bridge');
const tsBridge = read('src/native/Optimizer.ts');
const kotlinModule = read(`${JAVA}/OptimizerModule.kt`);

const tsMethods = new Set(
  (tsBridge.match(/^\s{2}(\w+)\(/gm) || [])
    .map(line => line.trim().replace('(', ''))
    .filter(name => name !== 'constructor'),
);
const kotlinMethods = new Set(
  (kotlinModule.match(/@ReactMethod\s+fun\s+(\w+)\s*\(/g) || []).map(match =>
    match.replace(/@ReactMethod\s+fun\s+/, '').replace(/\s*\($/, ''),
  ),
);
const missingInKotlin = [...tsMethods].filter(name => !kotlinMethods.has(name));
const missingInJs = [...kotlinMethods].filter(
  name => !tsMethods.has(name) && name !== 'addListener' && name !== 'removeListeners',
);

check('Every JS native method exists in Kotlin', () => ({
  ok: missingInKotlin.length === 0,
  detail: missingInKotlin.length ? missingInKotlin.join(', ') : `${tsMethods.size} methods`,
}));

check('Every Kotlin React method is reachable from JS', () => ({
  ok: missingInJs.length === 0,
  detail: missingInJs.length ? missingInJs.join(', ') : `${kotlinMethods.size} methods`,
}));

check('Licence methods are present in JS and Kotlin', () => {
  const names = ['getLicenseState', 'beginPurchase', 'restorePurchase'];
  const ok = names.every(
    name => tsMethods.has(name) && kotlinMethods.has(name),
  );
  return {ok, detail: names.join(', ')};
});

check('Event names match: optimizerStatus and optimizerBlocked', () => {
  const controller = read('src/useOptimizer.ts');
  const ok =
    controller.includes("'optimizerStatus'") &&
    controller.includes("'optimizerBlocked'") &&
    kotlinModule.includes('"optimizerStatus"') &&
    read(`${JAVA}/blocker/BlockerService.kt`).includes('"optimizerBlocked"');
  return {ok};
});

check('Status payload carries the v8 auto-start, recent and licence fields', () => {
  const status = kotlinModule.slice(kotlinModule.indexOf('private fun statusMap'));
  const bridge = tsBridge.slice(tsBridge.indexOf('function normaliseStatus'));
  const fields = [
    'autoStarted',
    'recentAppCount',
    'recentWindowMinutes',
    'autoStartLevel',
    'autoStartSuppressed',
    'watcherRunning',
    'strictModeEnabled',
    'strictBlockingActive',
    'blockerPaused',
    'blockerPausedUntil',
    'batterySaverOn',
  ];
  const missingKotlin = fields.filter(name => !status.includes(`"${name}"`));
  const missingJs = fields.filter(name => !bridge.includes(name));
  return {
    ok: missingKotlin.length === 0 && missingJs.length === 0,
    detail:
      missingKotlin.length || missingJs.length
        ? `missing: ${[...missingKotlin, ...missingJs].join(', ')}`
        : `${fields.length} fields + policy + permissions`,
  };
});

/* ------------------------------------------------------- limits / privacy */
heading('Limits and privacy');
check('No six-app cap remains in JS, Kotlin or the client config', () => {
  const config = read('src/config.ts');
  const optimizer = read('src/native/Optimizer.ts');
  const store = read(`${JAVA}/Store.kt`);
  const sync = read('src/sync/SyncClient.ts');
  const ok =
    !/MAX_APPS/.test(config) &&
    !/\.slice\(0,\s*6\)/.test(optimizer) &&
    !/\.take\(6\)/.test(store) &&
    !/whitelist|allowedApps/i.test(optimizer + store + sync);
  return {
    ok,
    detail: ok ? 'recent-use rule replaces the whitelist' : 'an old cap still appears',
  };
});

check('Migration 003 removes the cap and allows counts up to 500', () => {
  const migration = read('supabase/migrations/003_v8_unlimited_apps.sql');
  const schema = read('supabase/migrations/001_schema.sql');
  const script = read('supabase/tests/security-checks.mjs');
  const ok =
    migration.includes('drop constraint if exists sessions_allowed_app_count_check') &&
    migration.includes('between 0 and 500') &&
    schema.includes('allowed_app_count between 1 and 6') &&
    script.includes('allowed_app_count: 7') &&
    script.includes('allowed_app_count: 501');
  return {ok, detail: '003 widens the old 001 check'};
});

check('Telemetry never carries app package names', () => {
  const sync = read('src/sync/SyncClient.ts');
  const wire = read('src/sync/supabase.ts');
  const bad = /allowed_apps|packageNames|package_name|allowedPackages/.test(sync + wire);
  return {ok: !bad, detail: bad ? 'a package list appears in the sync client' : 'counts only'};
});

check('Device registration pins one session and retries even with an empty queue', () => {
  const sync = read('src/sync/SyncClient.ts');
  const wire = read('src/sync/supabase.ts');
  const start = sync.indexOf('const inserted = await apiRequest');
  const insert = sync.slice(start, sync.indexOf('let id = Array.isArray(inserted)', start));
  const runStart = sync.indexOf('private async runFlush()');
  const runEnd = sync.indexOf('private async ensureReady()', runStart);
  const flush = sync.slice(runStart, runEnd);
  const readyAt = flush.indexOf('if (!(await this.ensureReady()))');
  const materialiseAt = flush.indexOf('await this.materialisePending()');
  const emptyAt = flush.indexOf('if (outbox.size() === 0)');
  return {
    ok:
      sync.includes('resolution=ignore-duplicates,return=representation') &&
      !sync.includes('resolution=merge-duplicates') &&
      wire.includes('options.session ?? (await ensureAuth())') &&
      insert.includes('session: auth') &&
      readyAt >= 0 &&
      readyAt < materialiseAt &&
      materialiseAt < emptyAt &&
      sync.includes('lastError = `${phase}:'),
    detail: 'token, owner_id and pending rows stay in lockstep',
  };
});

check('Battery samples are queued after their session row', () => {
  const sync = read('src/sync/SyncClient.ts');
  const start = sync.indexOf('async sendBatterySamples');
  const end = sync.indexOf('async sendDiagnostics', start);
  const body = sync.slice(start, end);
  const materialiseAt = body.indexOf('await this.materialisePending()');
  const enqueueAt = body.indexOf('await outbox.enqueue(');
  const flushStart = sync.indexOf('private async runFlush()');
  const flushEnd = sync.indexOf('private async ensureReady()', flushStart);
  const flush = sync.slice(flushStart, flushEnd);
  return {
    ok:
      materialiseAt >= 0 &&
      enqueueAt > materialiseAt &&
      flush.includes("if (key.startsWith('session:'))") &&
      flush.includes("if (key.startsWith('samples:'))") &&
      flush.includes('priority(a.key) - priority(b.key)') &&
      flush.includes("error.status === 403 && item.key.startsWith('samples:')"),
    detail: 'session INSERT runs before samples INSERT even under a start race',
  };
});

check('First anonymous sign-in is saved before any REST call', () => {
  const wire = read('src/sync/supabase.ts');
  const start = wire.indexOf('export async function ensureAuth');
  const end = wire.indexOf('export async function currentAuth', start);
  const body = wire.slice(start, end);
  return {
    ok:
      body.includes('const fresh = await signInAnonymously()') &&
      body.includes('await persist(fresh)') &&
      !/:\s*await signInAnonymously\(\);/.test(body),
    detail: 'one stable anonymous user per install',
  };
});

check('Recent-use timestamps stay on the device', () => {
  const store = read(`${JAVA}/Store.kt`);
  const sync = read('src/sync/SyncClient.ts');
  const ok =
    store.includes('usage_last_foreground') &&
    store.includes('fun noteAppUsed') &&
    store.includes('fun recentPackages') &&
    !/usage_last_foreground|recentPackages|noteAppUsed/.test(sync);
  return {ok};
});

check('No service_role key in the app or preview', () => {
  // Comments may warn about service_role. What matters is a real secret value
  // or a service-role variable reaching the bundle.
  const appFiles = ['src/config.ts', 'src/sync/supabase.ts'].filter(has);
  const offenders = appFiles.filter(file =>
    /sb_secret_|service_role_key|SERVICE_ROLE_KEY/i.test(read(file)),
  );
  const previewBad = /sb_secret_|SERVICE_ROLE_KEY/.test(read('preview/index.html'));
  return {
    ok: offenders.length === 0 && !previewBad,
    detail: offenders.length ? offenders.join(', ') : 'publishable key only',
  };
});

check('Diagnostics log holds event names and counts only', () => {
  const diag = read(`${JAVA}/Diag.kt`);
  return {
    ok: diag.includes('event') && diag.includes('count') && !diag.includes('packageName'),
  };
});

/* ------------------------------------------------------------- android */
heading('Android project');
check('Accessibility component in setup.js matches the manifest', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  const setup = read('setup.js');
  const ok =
    manifest.includes('android:name=".blocker.BlockerService"') &&
    setup.includes("'com.quickrecharge.app/com.optimizer.blocker.BlockerService'");
  return {ok};
});

check('Setup still forwards the Metro port over USB', () => {
  const setup = read('setup.js');
  return {
    ok: setup.includes("'reverse'") && setup.includes('tcp:8081'),
    detail: 'adb reverse tcp:8081',
  };
});

check('Required permissions are declared', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  const needed = [
    'android.permission.WRITE_SETTINGS',
    'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
    'android.permission.RECEIVE_BOOT_COMPLETED',
    'android.permission.FOREGROUND_SERVICE_SPECIAL_USE',
    'android.permission.KILL_BACKGROUND_PROCESSES',
  ];
  const missing = needed.filter(permission => !manifest.includes(permission));
  return {
    ok: missing.length === 0 && !manifest.includes('SYSTEM_ALERT_WINDOW'),
    detail: missing.length ? `missing: ${missing.join(', ')}` : 'no overlay permission needed',
  };
});

check('Debug reaches Metro over localhost while release keeps cleartext off', () => {
  const main = read('android/app/src/main/AndroidManifest.xml');
  const debug = read('android/app/src/debug/AndroidManifest.xml');
  const config = read('android/app/src/debug/res/xml/network_security_config_debug.xml');
  return {
    ok:
      main.includes('android:usesCleartextTraffic="false"') &&
      !main.includes('networkSecurityConfig') &&
      debug.includes('network_security_config_debug') &&
      debug.includes('tools:replace="android:usesCleartextTraffic"') &&
      config.includes('<base-config cleartextTrafficPermitted="false" />') &&
      config.includes('<domain-config cleartextTrafficPermitted="true">') &&
      config.includes('<domain includeSubdomains="false">localhost</domain>') &&
      config.includes('<domain includeSubdomains="false">10.0.2.2</domain>'),
    detail: 'debug localhost only; release cleartext disabled',
  };
});

check('Boot receiver restarts the watcher after reboot and update', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  const boot = read(`${JAVA}/BootReceiver.kt`);
  return {
    ok:
      manifest.includes('android:name=".BootReceiver"') &&
      manifest.includes('android.intent.action.BOOT_COMPLETED') &&
      manifest.includes('android.intent.action.MY_PACKAGE_REPLACED') &&
      boot.includes('BOOT_COMPLETED') &&
      boot.includes('MY_PACKAGE_REPLACED') &&
      boot.includes('AutoStartController.sync'),
  };
});

check('Foreground watcher is declared as specialUse', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  const ok =
    manifest.includes('android:name=".power.PowerService"') &&
    manifest.includes('android.permission.FOREGROUND_SERVICE') &&
    manifest.includes('android:foregroundServiceType="specialUse"') &&
    manifest.includes('PROPERTY_SPECIAL_USE_FGS_SUBTYPE');
  return {ok};
});

check('Unused-app prompt uses an accessibility overlay and reads no content', () => {
  const blocker = read(`${JAVA}/blocker/BlockerService.kt`);
  const config = read('android/app/src/main/res/xml/accessibility_service_config.xml');
  return {
    ok:
      blocker.includes('TYPE_ACCESSIBILITY_OVERLAY') &&
      blocker.includes('ALLOW FOR') &&
      blocker.includes('KEEP OPTIMISED') &&
      blocker.includes('UsagePolicy.WINDOW_MINUTES') &&
      blocker.includes('GLOBAL_ACTION_HOME') &&
      config.includes('android:canRetrieveWindowContent="false"') &&
      config.includes('typeWindowStateChanged'),
  };
});

check('Prompt never stays orphaned after Home, screen off or reconnect', () => {
  const blocker = read(`${JAVA}/blocker/BlockerService.kt`);
  const serviceConnected = blocker.slice(
    blocker.indexOf('override fun onServiceConnected()'),
    blocker.indexOf('override fun onAccessibilityEvent'),
  );
  return {
    ok:
      blocker.includes('ACTION_SCREEN_OFF') &&
      blocker.includes('registerReceiver(screenReceiver') &&
      blocker.includes('unregisterReceiver(screenReceiver)') &&
      blocker.includes('prompt_dismissed_screen_off') &&
      serviceConnected.includes('dismissPrompt()') &&
      blocker.includes('GLOBAL_ACTION_HOME') &&
      blocker.includes('override fun onDestroy()') &&
      blocker.slice(blocker.indexOf('override fun onDestroy()')).includes('dismissPrompt()'),
    detail: 'screen-off, reconnect and teardown all remove the overlay',
  };
});

check('Auto-start uses the exact 30% policy and manual End suppresses restart', () => {
  const policy = read(`${JAVA}/power/AutoStartPolicy.kt`);
  const power = read(`${JAVA}/power/PowerService.kt`);
  const controller = read(`${JAVA}/power/AutoStartController.kt`);
  const autoTests = read(`${TEST}/power/AutoStartPolicyTest.kt`);
  const ok =
    /const val LEVEL = 30/.test(policy) &&
    policy.includes('WINDOW_MINUTES = 30') &&
    policy.includes('level < LEVEL') &&
    !policy.includes('starts at the first lower reading') &&
    autoTests.includes('neverStartsAtFirstReadingBelowThirty') &&
    autoTests.includes('waitsBelowThirtyThenStartsWhenItReachesThirty') &&
    power.includes('AutoStartPolicy.evaluate') &&
    power.includes('AutoStartPolicy.LEVEL') &&
    power.includes('Store.isAutoSuppressed') &&
    power.includes('waits for ${AutoStartPolicy.LEVEL}%') &&
    controller.includes('LicenseManager.isUnlocked') &&
    kotlinModule.includes('AutoStartController.sync') &&
    kotlinModule.includes('level <= AutoStartPolicy.LEVEL') &&
    kotlinModule.includes('setAutoSuppressed');
  return {ok, detail: 'exact 30% only; below 30 waits; manual End <=30 suppresses until above 30'};
});

check('Charging wait uses charger connection, not BatteryStats isCharging', () => {
  const power = read(`${JAVA}/power/PowerService.kt`);
  const battery = read(`${JAVA}/power/BatteryCharging.kt`);
  const tests = read(`${TEST}/power/BatteryChargingTest.kt`);
  return {
    ok:
      power.includes('BatteryReader.read(this)') &&
      !power.includes('batteryManager.isCharging') &&
      kotlinModule.includes('BatteryReader.read(reactContext)') &&
      !kotlinModule.includes('manager.isCharging') &&
      battery.includes('isPluggedOrCharging') &&
      battery.includes('plugged != 0') &&
      battery.includes('EXTRA_PLUGGED') &&
      (tests.match(/@Test/g) || []).length >= 4,
    detail: 'weak chargers still count as plugged in on Android 15',
  };
});

check('Release builds get a 30-day trial, then one Google Play purchase unlocks them', () => {
  const license = read(`${JAVA}/license/LicenseManager.kt`);
  const trial = read(`${JAVA}/license/TrialPolicy.kt`);
  const trialTests = read(`${TEST}/license/TrialPolicyTest.kt`);
  const store = read(`${JAVA}/Store.kt`);
  const gradle = read('android/app/build.gradle');
  const mainBools = read('android/app/src/main/res/values/bools.xml');
  const testBools = read('android/app/src/standaloneTest/res/values/bools.xml');
  const workflow = read('.github/workflows/android-build.yml');
  const playWorkflow = read('.github/workflows/play-release.yml');
  const billing = read(`${JAVA}/license/PlayBillingLicenseProvider.kt`);
  const purchaseTests = read(`${TEST}/license/PlayPurchasesTest.kt`);
  const paywall = read('src/screens/PaywallScreen.tsx');
  const setup = read('src/screens/SetupScreen.tsx');
  const diagnostics = read('src/screens/DiagnosticsScreen.tsx');
  const wipe = store.slice(store.indexOf('fun wipeAll('), store.indexOf('private fun readSamples('));
  const ok =
    gradle.includes('buildConfig true') &&
    gradle.includes('standaloneTest {') &&
    gradle.includes('matchingFallbacks = ["release"]') &&
    mainBools.includes('<bool name="license_test_bypass">false</bool>') &&
    testBools.includes('<bool name="license_test_bypass">true</bool>') &&
    license.includes('BuildConfig.DEBUG') &&
    license.includes('R.bool.license_test_bypass') &&
    license.includes('paymentsOpen = provider.id == PlayBillingLicenseProvider.ID') &&
    billing.includes('.acknowledgePurchase(') &&
    billing.includes('.queryPurchasesAsync(') &&
    billing.includes('formattedPrice') &&
    (purchaseTests.match(/@Test/g) || []).length >= 4 &&
    gradle.includes('com.android.billingclient:billing:') &&
    !playWorkflow.includes('QUICKRECHARGE_LICENSE_BACKEND_URL') &&
    license.includes('TrialPolicy.status') &&
    license.includes('Store.trialStartedAt') &&
    license.includes('Payments are not open yet') &&
    license.includes('trialActive') &&
    license.includes('trialDaysLeft') &&
    license.includes('paymentsOpen') &&
    trial.includes('TRIAL_DAYS = 30') &&
    trial.includes('DAY_MS = 24L * 60L * 60L * 1000L') &&
    trial.includes('fun status(startedAt: Long, now: Long)') &&
    (trialTests.match(/@Test/g) || []).length >= 5 &&
    store.includes('KEY_TRIAL_STARTED') &&
    store.includes('fun trialStartedAt') &&
    wipe.includes('KEY_TRIAL_STARTED') &&
    kotlinModule.includes('LicenseManager.isUnlocked') &&
    kotlinModule.includes('LicenseManager.purchase') &&
    kotlinModule.includes('LicenseManager.restore') &&
    kotlinModule.includes('putBoolean("paymentsOpen"') &&
    kotlinModule.includes('putBoolean("trialActive"') &&
    paywall.includes('30-DAY FREE TRIAL') &&
    paywall.includes('Restore purchase') &&
    paywall.includes('Trial ended') &&
    paywall.includes('START') === false &&
    !/No ads(?! after you buy)/.test(paywall) &&
    setup.includes('trialDaysLeft') &&
    diagnostics.includes('paymentsOpen') &&
    workflow.includes('assembleStandaloneTest') &&
    workflow.includes('optimizer-standalone-test-apk');
  return {
    ok,
    detail: '30-day trial from first launch; then a one-time Google Play purchase at the local price',
  };
});

check('Automated test stability and activation flow respect the licence gate', () => {
  const controller = read(`${JAVA}/power/AutoStartController.kt`);
  const service = read(`${JAVA}/power/PowerService.kt`);
  const license = read(`${JAVA}/license/LicenseManager.kt`);
  const ok =
    controller.includes('LicenseManager.isUnlocked(context)') &&
    controller.includes('Store.isActive(context)') &&
    controller.includes('Store.endSession(context)') &&
    controller.includes('PowerController.restore(context)') &&
    service.includes('session_ended_license_locked') &&
    license.includes('entitlementValid = localUnlocked') &&
    license.includes('unlocked = localUnlocked || trial.active');
  return {ok, detail: 'expired trial stops watcher and ends any active session'};
});

check('AdMob fullscreen ad shows only after the user closes a session summary', () => {
  const gradle = read('android/app/build.gradle');
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  const policy = read(`${JAVA}/ads/AdsPolicy.kt`);
  const policyTests = read(`${TEST}/ads/AdsPolicyTest.kt`);
  const ads = read(`${JAVA}/ads/AdsController.kt`);
  const activity = read(`${JAVA}/MainActivity.kt`);
  const service = read(`${JAVA}/power/PowerService.kt`);
  const store = read(`${JAVA}/Store.kt`);
  const module = read(`${JAVA}/OptimizerModule.kt`);
  const paywall = read('src/screens/PaywallScreen.tsx');
  const privacy = read('src/screens/PrivacyScreen.tsx');
  const session = read(`${JAVA}/ads/SessionAd.kt`);
  const hook = read('src/useOptimizer.ts');
  const ok =
    gradle.includes('com.google.android.libraries.ads.mobile.sdk:ads-mobile-sdk:1.7.0') &&
    manifest.includes('com.google.android.gms.ads.APPLICATION_ID') &&
    manifest.includes(
      'android:value="ca-app-pub-5536959332977881~2685110602"',
    ) &&
    manifest.includes('tools:overrideLibrary="androidx.javascriptengine"') &&
    policy.includes('ADMOB_APP_ID = "ca-app-pub-5536959332977881~2685110602"') &&
    policy.includes(
      'RELEASE_INTERSTITIAL_UNIT_ID = "ca-app-pub-5536959332977881/3836887668"',
    ) &&
    policy.includes(
      'TEST_INTERSTITIAL_UNIT_ID = "ca-app-pub-3940256099942544/1033173712"',
    ) &&
    policy.includes('fun interstitialUnitId(isTestBuild: Boolean)') &&
    (policyTests.match(/@Test/g) || []).length >= 3 &&
    ads.includes('MobileAds.initialize(app, config)') &&
    ads.includes('InitializationConfig.Builder(AdsPolicy.ADMOB_APP_ID)') &&
    ads.includes('InterstitialAd.load(') &&
    ads.includes('AdRequest.Builder(interstitialUnitId(app)).build()') &&
    ads.includes('BuildConfig.DEBUG') &&
    ads.includes('R.bool.license_test_bypass') &&
    ads.includes('AdsPolicy.interstitialUnitId(isTestBuild(context))') &&
    session.includes('LicenseManager.isUnlocked(activity)') &&
    session.includes('ad_skipped_locked') &&
    session.includes('ready.show(activity)') &&
    session.includes('ad_not_ready') &&
    module.includes('withActivity(SessionAd::show)') &&
    !/startActivity\(|SessionAd/.test(service) &&
    !/SessionAd\.(show|prepare)/.test(activity) &&
    !store.includes('ACTIVATION_AD') &&
    (hook.match(/Optimizer\.showSessionAd\(\)/g) || []).length === 1 &&
    /const finishSummary = [\s\S]{0,260}?Optimizer\.showSessionAd\(\)/.test(hook) &&
    (hook.match(/Optimizer\.prepareSessionAd\(\)/g) || []).length === 1 &&
    /if \(sponsor\) \{\s*setScreen\('sponsor'\)/.test(hook) &&
    hook.includes('license?.unlocked && !license.entitlementValid') &&
    session.includes('LicenseManager.isPurchased(activity)') &&
    paywall.includes('Fullscreen ads') &&
    paywall.includes('Google AdMob') &&
    privacy.includes('Fullscreen ads') &&
    privacy.includes('Google AdMob') &&
    privacy.includes('advertising ID');
  return {
    ok,
    detail: 'GMA Next-Gen 1.7.0; release unit vs test unit; after the session summary, never self-launched',
  };
});

check('Website and chat do not claim the app is ad-free', () => {
  const files = ['website/index.html', 'website/terms.html', 'website/app.js', 'website-functions/support-chat.js'];
  const bad = files.filter(file =>
    /no ads(?! after)|no advertising|no (third-party )?trackers/i.test(read(file).replace('the app has no ads', '')),
  );
  return {ok: bad.length === 0, detail: bad.join(', ') || 'ads disclosed for the free trial'};
});

check('Sponsor ads are labelled, read-only for the app and counted without user data', () => {
  const sql = read('supabase/migrations/005_sponsor_ads.sql');
  const client = read('src/sponsor.ts');
  const screen = read('src/screens/SponsorScreen.tsx');
  const ok =
    sql.includes('enable row level security') &&
    sql.includes('revoke all on table public.sponsor_ads from public, anon, authenticated') &&
    !/grant (insert|update|delete|all)/i.test(sql) &&
    sql.includes("set search_path = ''") &&
    screen.includes('Sponsored') &&
    screen.includes('Close ad') &&
    client.includes("startsWith('https://')") &&
    !/access_token|user_id|device/i.test(client);
  return {ok, detail: 'marked Sponsored, closable at once, totals only'};
});

check('Direct-APK licence provider verifies device-bound backend tokens', () => {
  const crypto = read(`${JAVA}/license/LicenseCrypto.kt`);
  const provider = read(`${JAVA}/license/DirectApkLicenseProvider.kt`);
  const manager = read(`${JAVA}/license/LicenseManager.kt`);
  const tests = read(`${TEST}/license/LicenseCryptoTest.kt`);
  const gradle = read('android/app/build.gradle');
  const ok =
    crypto.includes('SHA256withECDSA') &&
    crypto.includes('fingerprintHex') &&
    crypto.includes('expectedFingerprint') &&
    provider.includes('AndroidKeyStore') &&
    provider.includes('secp256r1') &&
    provider.includes('/v1/checkout') &&
    provider.includes('/v1/challenge') &&
    provider.includes('/v1/claim') &&
    provider.includes('LicenseCrypto.verifyToken') &&
    provider.includes('BuildConfig.DEBUG') &&
    provider.includes('host == "localhost"') &&
    manager.includes('DirectApkLicenseProvider.fromBuildConfig()') &&
    manager.includes('PlayBillingLicenseProvider()') &&
    manager.includes('entitlementToken') &&
    manager.includes('Store.clearLicenseEntitlement') &&
    gradle.includes('"LICENSE_BACKEND_URL"') &&
    gradle.includes('"LICENSE_PUBLIC_KEY"') &&
    gradle.includes('quickrechargeLicenseBackendUrl') &&
    gradle.includes('quickrechargeLicensePublicKey') &&
    (tests.match(/@Test/g) || []).length >= 5;
  return {
    ok,
    detail: 'Keystore key + offline token check; backend URL/key required at build time',
  };
});

check('Direct-APK licence backend and service-role order table are covered', () => {
  const backend = read('backend/licensing.mjs');
  const migration = read('supabase/migrations/004_license_orders.sql');
  const migrationSql = migration.replace(/--.*$/gm, '');
  const workflow = read('.github/workflows/android-build.yml');
  const pkg = JSON.parse(read('package.json'));
  const paywall = read('src/screens/PaywallScreen.tsx');
  const tests = read('backend/test/licensing.test.mjs');
  const tableStart = migrationSql.indexOf('create table');
  const tableEnd = migrationSql.indexOf(');', tableStart);
  const tableDef =
    tableStart >= 0 && tableEnd > tableStart
      ? migrationSql.slice(tableStart, tableEnd + 2)
      : '';
  const ok =
    backend.includes('x-paystack-signature') &&
    backend.includes("createHmac('sha512'") &&
    backend.includes('timingSafeEqual') &&
    backend.includes('challenge_expired') &&
    backend.includes('device_signature_invalid') &&
    backend.includes('verifyDeviceSignature') &&
    backend.includes('amount !== order.amount') &&
    backend.includes('class SupabaseLicenseStore') &&
    backend.includes('status=eq.pending') &&
    backend.includes('status=in.(pending,paid)') &&
    tests.includes('/v1/webhook/paystack') &&
    migrationSql.includes('create table if not exists public.license_orders') &&
    migrationSql.includes('enable row level security') &&
    migrationSql.includes(
      'revoke all on table public.license_orders from public, anon, authenticated',
    ) &&
    tableDef.length > 0 &&
    !/email/i.test(tableDef) &&
    Boolean(pkg.scripts?.['test:license']) &&
    workflow.includes('npm run test:license') &&
    paywall.includes('Direct checkout (device-bound)') &&
    paywall.includes('Refresh licence') &&
    paywall.includes("license?.provider === 'direct_apk'");
  return {
    ok,
    detail: 'signed webhook, device proof, service-role-only table, honest paywall copy',
  };
});

check('Direct-APK licence backend has a Netlify adapter and live status page', () => {
  const adapter = read('netlify/functions/api.js');
  const shim = read('netlify/functions/licensing.mjs');
  const html = read('netlify/public/index.html');
  const redirects = read('netlify/public/_redirects');
  const tests = read('backend/test/netlify.test.mjs');
  const ok =
    adapter.includes('createNetlifyHandler') &&
    adapter.includes('exports.handler = createNetlifyHandler()') &&
    adapter.includes("import('./licensing.mjs')") &&
    shim.includes('../../backend/licensing.mjs') &&
    redirects.includes('/health /.netlify/functions/api 200') &&
    redirects.includes('/v1/* /.netlify/functions/api 200') &&
    redirects.includes('/checkout/* /.netlify/functions/api 200') &&
    html.includes("fetch('/health'") &&
    html.includes('providerConfigured') &&
    html.includes('storeReady') &&
    html.includes('Release builds stay locked') &&
    tests.includes('Netlify adapter maps /health') &&
    tests.includes('Netlify adapter handles JSON, base64 bodies');
  return {
    ok,
    detail: 'Netlify function adapter, rewrites and honest /health status page',
  };
});

check('Standalone loggers cover matched 10-hour drain and realistic daily-use A/B', () => {
  const service = read(`${JAVA}/power/PowerService.kt`);
  const battery = read(`${JAVA}/power/BatteryCharging.kt`);
  const daily = read('android/app/src/standaloneTest/java/com/optimizer/DailyLoggerService.kt');
  const standaloneManifest = read('android/app/src/standaloneTest/AndroidManifest.xml');
  const receiver = read('android/app/src/standaloneTest/java/com/optimizer/TestControlReceiver.kt');
  const script = read('tools/daily_ab.sh');
  const report = read('tools/daily_use_report.py');
  const protocol = read('measurements/2026-12-31/DAILY_USE_PROTOCOL.md');
  const ok =
    service.includes('DEFAULT_DRAIN_SECONDS = 36_000L') &&
    service.includes('DRAIN_STOP_LEVEL = 5') &&
    service.includes('drain_${arm.label}_sys.csv') &&
    service.includes('drain_${drainLabel}_done') &&
    service.includes('drain_arm') &&
    service.includes('prepareDrainState()') &&
    service.includes('resetDrainRun(arm)') &&
    service.includes('Store.session(this)') &&
    service.includes('$chargingNow,$recent') &&
    battery.includes('BATTERY_PROPERTY_CAPACITY') &&
    battery.includes('fun chooseLevel(') &&
    !service.includes('1_110L') &&
    !service.includes('drain_B_sys.csv') &&
    daily.includes('class DailyLoggerService') &&
    daily.includes('daily_${label}_sys.csv') &&
    daily.includes('screen_on_ms') &&
    daily.includes('unlocks') &&
    daily.includes('SAMPLE_INTERVAL_MS = 60_000L') &&
    !daily.includes('ACQUIRE_CAUSES_WAKEUP') &&
    !daily.includes('newWakeLock') &&
    !daily.includes('dumpsys battery') &&
    standaloneManifest.includes('.DailyLoggerService') &&
    standaloneManifest.includes('battery_daily_use_logger') &&
    receiver.includes('ACTION_DAILY_MODE') &&
    receiver.includes('daily_mode=off') &&
    receiver.includes('daily_mode=auto') &&
    script.includes('daily_ab.sh') &&
    script.includes('TEST_DAILY_MODE') &&
    script.includes('DailyLoggerService') &&
    script.includes('refuses') === false &&
    script.includes('DAILY_ALLOW_LOW') &&
    report.includes('EXPECTED_HEADER') &&
    report.includes('mAh_per_discharge_hour') &&
    report.includes('screen_on_hours_total') &&
    protocol.includes('two valid days per arm') &&
    protocol.includes('Power Mode off') &&
    protocol.includes('exactly 30%');
  return {ok, detail: '10-hour drain logger kept; daily logger has no wake lock/mock, records screen-on/unlocks, A off/B auto-start script, report and protocol'};
});

check('Kotlin unit tests cover the 30% rule, recent window, strict mode and settings caps', () => {
  const policyTests = read(`${TEST}/power/PowerPolicyTest.kt`);
  const autoTests = read(`${TEST}/power/AutoStartPolicyTest.kt`);
  const batteryTests = read(`${TEST}/power/BatteryChargingTest.kt`);
  const clockTests = read(`${TEST}/power/SessionClockTest.kt`);
  const strictTests = read(`${TEST}/blocker/StrictModePolicyTest.kt`);
  const trialTests = read(`${TEST}/license/TrialPolicyTest.kt`);
  const adsTests = read(`${TEST}/ads/AdsPolicyTest.kt`);
  const policyCount = (policyTests.match(/@Test/g) || []).length;
  const autoCount = (autoTests.match(/@Test/g) || []).length;
  const batteryCount = (batteryTests.match(/@Test/g) || []).length;
  const clockCount = (clockTests.match(/@Test/g) || []).length;
  const strictCount = (strictTests.match(/@Test/g) || []).length;
  const trialCount = (trialTests.match(/@Test/g) || []).length;
  const adsCount = (adsTests.match(/@Test/g) || []).length;
  return {
    ok:
      policyCount >= 14 &&
      autoCount >= 13 &&
      batteryCount >= 5 &&
      clockCount >= 6 &&
      strictCount >= 7 &&
      trialCount >= 5 &&
      adsCount >= 3,
    detail: `${policyCount} policy + ${autoCount} auto-start + ${batteryCount} charging + ${clockCount} clock + ${strictCount} strict + ${trialCount} trial + ${adsCount} ads tests`,
  };
});

check('Strict app blocking is optional and safe mode is the default', () => {
  const store = read(`${JAVA}/Store.kt`);
  const policy = read(`${JAVA}/blocker/StrictModePolicy.kt`);
  const blocker = read(`${JAVA}/blocker/BlockerService.kt`);
  const controller = read(`${JAVA}/power/AutoStartController.kt`);
  const module = read(`${JAVA}/OptimizerModule.kt`);
  const service = read(`${JAVA}/power/PowerService.kt`);
  const tile = read(`${JAVA}/blocker/StrictBlockerTileService.kt`);
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  const strings = read('android/app/src/main/res/values/strings.xml');
  const guide = read('src/screens/SetupGuide.tsx');
  const setup = read('src/screens/SetupScreen.tsx');
  const hook = read('src/useOptimizer.ts');
  const active = read('src/screens/ActiveScreen.tsx');
  const diagnostics = read('src/screens/DiagnosticsScreen.tsx');
  const health = read('src/health.ts');
  const startBlock = module.slice(
    module.indexOf('fun startSession('),
    module.indexOf('fun endSession('),
  );
  const shouldRun = controller.slice(
    controller.indexOf('fun shouldRun('),
    controller.indexOf('fun sync('),
  );
  const ok =
    store.includes('getBoolean(KEY_STRICT_MODE, false)') &&
    store.includes('fun setStrictModeEnabled(') &&
    store.includes('fun setBlockerPausedUntil(') &&
    policy.includes('fun shouldGovern(') &&
    policy.includes('DEFAULT_PAUSE_MINUTES = 30') &&
    blocker.includes('strictEnabled = Store.isStrictModeEnabled(this)') &&
    blocker.includes('StrictModePolicy.shouldGovern(') &&
    blocker.includes('Store.noteAppUsed(this, packageName, now)') &&
    !shouldRun.includes('isAccessibilityEnabled') &&
    !startBlock.includes('blocker_off') &&
    !startBlock.includes('isAccessibilityEnabled') &&
    module.includes('fun setStrictMode(') &&
    module.includes('fun pauseBlocker(') &&
    module.includes('fun openBatterySaverSettings(') &&
    module.includes('"strictBlockingActive"') &&
    module.includes('"blockerPaused"') &&
    module.includes('"batterySaverOn"') &&
    service.includes('ACTION_PAUSE_BLOCKER') &&
    service.includes('ACTION_RESUME_BLOCKER') &&
    service.includes('addBlockerAction(') &&
    service.includes('pausedSuffix()') &&
    tile.includes('TileService') &&
    tile.includes('StrictModePolicy.pauseUntil') &&
    manifest.includes('.blocker.StrictBlockerTileService') &&
    manifest.includes('android.service.quicksettings.action.QS_TILE') &&
    strings.includes('Optional strict app blocking') &&
    strings.includes('Safe mode works without this service') &&
    guide.includes("key: 'writeSettings'") &&
    !guide.includes("key: 'accessibility',\n    field: 'accessibility'") &&
    guide.includes('ADVANCED · OPTIONAL') &&
    guide.includes('Turn on strict mode…') &&
    guide.includes('Android Battery Saver') &&
    guide.includes('does not let a normal app switch system Battery Saver') &&
    read('setup.js').includes("case '--strict-accessibility'") &&
    read('setup.js').includes('if (!strictAccessibility)') &&
    setup.includes('OFF · SAFE DEFAULT') &&
    setup.includes('Safe mode is the default') &&
    setup.includes('Open Battery Saver settings') &&
    setup.includes('onSetStrictMode(false)') &&
    hook.includes('corePermissionsOn') &&
    !hook.includes('permissions.accessibility &&') &&
    active.includes('Safe mode is active') &&
    active.includes('Strict prompts are paused') &&
    active.includes('Pause prompts') &&
    diagnostics.includes('OFF · SAFE MODE') &&
    diagnostics.includes('System Battery Saver') &&
    health.includes('strict_mode_enabled') &&
    health.includes('blocker_paused_tile');
  return {
    ok,
    detail: 'safe default needs no accessibility; strict mode warns, pauses 30m and can be turned off',
  };
});

check('Session clock excludes charging and summary reports on-battery time', () => {
  const store = read(`${JAVA}/Store.kt`);
  const clock = read(`${JAVA}/power/SessionClock.kt`);
  const service = read(`${JAVA}/power/PowerService.kt`);
  const module = read(`${JAVA}/OptimizerModule.kt`);
  const hook = read('src/useOptimizer.ts');
  const summary = read('src/screens/SummaryScreen.tsx');
  const preview = read('preview/index.html');
  const endBlock = hook.slice(
    hook.indexOf('const result: SessionSummary'),
    hook.indexOf('setSummary(result)'),
  );
  return {
    ok:
      clock.includes('if (wasCharging || lastAt <= 0L || now <= lastAt)') &&
      clock.includes('return safeAccumulated + (now - lastAt)') &&
      store.includes('SessionClock.advance(') &&
      store.includes('KEY_CHARGED_DURING') &&
      store.includes('noteBatteryForSession(') &&
      !service.includes('private fun elapsedMinutes(session: SessionState)') &&
      service.includes('Store.noteBatteryForSession(this, charging)') &&
      module.includes('Store.noteBatteryForSession(reactContext, charging)') &&
      module.includes('"chargedDuringSession"') &&
      hook.includes('before?.elapsedMinutes') &&
      !endBlock.includes('endedAt - startedAt') &&
      summary.includes('chargedDuringSession') &&
      summary.includes('charging paused the clock') &&
      preview.includes('if (state.charging && state.running)') &&
      preview.includes('charged: state.chargedDuringSession') &&
      preview.includes('state.elapsed += 2;'),
    detail: 'charging time skipped; summary uses native on-battery elapsed minutes',
  };
});

check('Active screen labels background trimming truthfully', () => {
  const active = read('src/screens/ActiveScreen.tsx');
  const preview = read('preview/index.html');
  return {
    ok:
      active.includes("trimBackground ? 'TRIMMING' : 'NORMAL'") &&
      !active.includes("trimBackground ? 'PAUSED'") &&
      preview.includes("policy.trim ? 'TRIMMING' : 'NORMAL'"),
    detail: 'trimming active is not shown as paused',
  };
});

check('Power restore path exists next to the apply path', () => {
  const controller = read(`${JAVA}/power/PowerController.kt`);
  return {
    ok:
      controller.includes('fun apply') &&
      controller.includes('fun restore') &&
      controller.includes('recoverIfNeeded') &&
      controller.includes('fun trimBackground'),
  };
});

check('Policy status reports the settings actually on the phone', () => {
  const controller = read(`${JAVA}/power/PowerController.kt`);
  const policy = read(`${JAVA}/power/PowerPolicy.kt`);
  const module = read(`${JAVA}/OptimizerModule.kt`);
  return {
    ok:
      controller.includes('fun currentSettings') &&
      controller.includes('PowerPolicy.effectiveBrightness') &&
      controller.includes('PowerPolicy.effectiveTimeoutMs') &&
      controller.includes('brightness_apply_failed') &&
      controller.includes('timeout_apply_failed') &&
      policy.includes('fun effectiveBrightness') &&
      policy.includes('fun effectiveTimeoutMs') &&
      module.includes('PowerController.currentSettings(reactContext)') &&
      module.includes('applied?.brightness ?: decision.brightness') &&
      module.includes('applied?.timeout ?: decision.screenTimeoutMs'),
    detail: 'controller clamps, verifies writes and the active screen reads live settings',
  };
});

check('Power policy stays conservative on battery and never relaxes to full brightness', () => {
  const policy = read(`${JAVA}/power/PowerPolicy.kt`);
  const tests = read(`${TEST}/power/PowerPolicyTest.kt`);
  const preview = read('preview/index.html');
  const decide = policy.slice(policy.indexOf('fun decide('), policy.indexOf('fun effectiveBrightness('));
  const fullReturn = /return decision\(\s*PowerLevel\.FULL/.test(decide);
  return {
    ok:
      policy.includes('SAVER_AT_OR_BELOW_LEVEL = 80') &&
      policy.includes('CRITICAL_PROJECTED_MINUTES = 30') &&
      !fullReturn &&
      decide.includes('return decision(\n            PowerLevel.BALANCED,') &&
      tests.includes('fullBatteryDoesNotRelaxToFullBrightness') &&
      tests.includes('elapsedBeyondTargetStillConserves') &&
      preview.includes('if (level <= 80)') &&
      preview.includes('balanced power control'),
    detail: 'BALANCED above 80%, SAVER at/below 80% or behind target, CRITICAL low; no unplugged FULL',
  };
});

check('Ending Power Mode refreshes the watcher notification at once', () => {
  const module = read(`${JAVA}/OptimizerModule.kt`);
  const service = read(`${JAVA}/power/PowerService.kt`);
  return {
    ok:
      module.includes('PowerService.refresh(reactContext)') &&
      module.includes('PowerService.isRunning && AutoStartController.shouldRun(reactContext)') &&
      service.includes('fun refresh(context: Context)') &&
      service.includes('watcher_refresh_failed'),
    detail: 'no stale "left" notification after End',
  };
});

/* ------------------------------------------------------ trust / privacy */
heading('Trust, privacy and recovery');
check('Delete my data wipes local stores, restores settings and keeps the licence', () => {
  const module = read(`${JAVA}/OptimizerModule.kt`);
  const store = read(`${JAVA}/Store.kt`);
  const controller = read('src/useOptimizer.ts');
  const sync = read('src/sync/SyncClient.ts');
  const queue = read('src/sync/queue.ts');
  const privacy = read('src/screens/PrivacyScreen.tsx');
  const deleteBlock = module.slice(
    module.indexOf('fun deleteMyData('),
    module.indexOf('fun getCrashes('),
  );
  const wipe = store.slice(store.indexOf('fun wipeAll('), store.indexOf('private fun readSamples('));
  return {
    ok:
      module.includes('@ReactMethod\n    fun deleteMyData(') &&
      deleteBlock.includes('PowerService.stop(reactContext)') &&
      deleteBlock.includes('PowerController.restore(reactContext)') &&
      deleteBlock.includes('Store.wipeAll(reactContext)') &&
      deleteBlock.includes('Diag.clear(reactContext)') &&
      wipe.includes('p.edit().clear()') &&
      wipe.includes('KEY_LICENSE') &&
      wipe.includes('KEY_TRIAL_STARTED') &&
      controller.includes('await Optimizer.deleteMyData()') &&
      controller.includes('await AsyncStorage.clear()') &&
      controller.includes('sync.deleteCloudData()') &&
      sync.includes('deleteCloudData()') &&
      sync.includes("method: 'DELETE'") &&
      sync.includes('/rest/v1/devices?id=eq.') &&
      sync.includes('async resetLocal()') &&
      queue.includes('async reset()') &&
      privacy.includes('Delete my data') &&
      privacy.includes('purchase entitlement is kept'),
    detail: 'native wipe + AsyncStorage + cloud rows; entitlement kept',
  };
});

check('Crash reporter keeps a local ring buffer and uploads only after opt-in', () => {
  const diag = read(`${JAVA}/Diag.kt`);
  const module = read(`${JAVA}/OptimizerModule.kt`);
  const store = read(`${JAVA}/Store.kt`);
  const bridge = read('src/native/Optimizer.ts');
  const screen = read('src/screens/DiagnosticsScreen.tsx');
  const recordBlock = diag.slice(diag.indexOf('fun recordCrash('), diag.indexOf('fun crashes('));
  return {
    ok:
      diag.includes('MAX_CRASHES = 5') &&
      diag.includes('CRASHES_KEY = "crash_log"') &&
      diag.includes('fun crashes(context: Context): List<CrashRecord>') &&
      diag.includes('fun clearCrashes(context: Context)') &&
      recordBlock.includes('if (Store.crashReportsOptIn(context))') &&
      recordBlock.includes('"crash:${kind.lowercase()}"') &&
      diag.includes('stack = Log.getStackTraceString(error).take(4000)') &&
      store.includes('crashReportsOptIn') &&
      module.includes('fun getCrashes(') &&
      module.includes('fun clearCrashes(') &&
      module.includes('fun setCrashReportsOptIn(') &&
      bridge.includes('setCrashReportsOptIn') &&
      bridge.includes('getCrashes') &&
      screen.includes('Crash reports (optional)') &&
      screen.includes('accessibilityRole="switch"'),
    detail: 'opt-in gates crash:* events; stack stays on phone',
  };
});

check('Diagnostics logs use readable labels next to raw event codes', () => {
  const screen = read('src/screens/DiagnosticsScreen.tsx');
  const health = read('src/health.ts');
  return {
    ok:
      screen.includes('eventLabel(entry.event)') &&
      screen.includes('{entry.event}') &&
      health.includes('export function eventLabel') &&
      health.includes('Allowed for 30 minutes') &&
      health.includes('Auto-started at 30%'),
    detail: 'plain-language label + original code',
  };
});

check('Privacy screen states what is stored and uploaded', () => {
  const screen = read('src/screens/PrivacyScreen.tsx');
  const policy = read('PRIVACY.md');
  return {
    ok:
      screen.includes('Stored on this phone') &&
      screen.includes('What leaves the phone') &&
      screen.includes('never collects app names') &&
      screen.includes('Crash reports') &&
      screen.includes('Trial & licence') &&
      screen.includes('Fullscreen ads') &&
      screen.includes('Google AdMob') &&
      screen.includes('PRIVACY.md') === false &&
      policy.includes('never stores app names') &&
      policy.includes('Delete my data') &&
      policy.toLowerCase().includes('capped at 200') &&
      policy.includes('Crash reports are off by default') &&
      policy.includes('Google AdMob') &&
      policy.includes('30-day free trial') &&
      policy.includes('Payments are deliberately switched off') === false,
    detail: 'plain words match the code and PRIVACY.md',
  };
});

/* ---------------------------------------------------- watcher / OEM UX */
check('Watcher health records ticks and exposes a restart path', () => {
  const store = read(`${JAVA}/Store.kt`);
  const service = read(`${JAVA}/power/PowerService.kt`);
  const controller = read(`${JAVA}/power/AutoStartController.kt`);
  const module = read(`${JAVA}/OptimizerModule.kt`);
  const bridge = read('src/native/Optimizer.ts');
  const types = read('src/types.ts');
  const health = read('src/health.ts');
  const setup = read('src/screens/SetupScreen.tsx');
  const deleteBlock = module.slice(
    module.indexOf('fun deleteMyData('),
    module.indexOf('fun getCrashes('),
  );
  return {
    ok:
      store.includes('fun watcherLastTick') &&
      store.includes('fun noteWatcherTick') &&
      store.includes('fun isWatcherPaused') &&
      controller.includes('Store.isWatcherPaused(context)') &&
      service.includes('Store.noteWatcherTick(this)') &&
      module.includes('"watcherLastTick"') &&
      module.includes('"watcherPaused"') &&
      module.includes('fun restartWatcher(') &&
      module.includes('PowerService.restart(reactContext)') &&
      module.includes('Store.setWatcherPaused(reactContext, false)') &&
      deleteBlock.includes('Store.setWatcherPaused(reactContext, true)') &&
      service.includes('fun restart(context: Context)') &&
      !service.slice(service.indexOf('fun restart(context: Context)'), service.indexOf('fun refresh(context: Context)')).includes('stop(context)') &&
      bridge.includes('restartWatcher') &&
      types.includes('watcherLastTick') &&
      types.includes('watcherPaused') &&
      health.includes('WATCHER_STALE_MS = 3 * 60_000') &&
      health.includes('export function watcherStale') &&
      setup.includes('staleWatcher') &&
      setup.includes('Watcher has not ticked recently') &&
      setup.includes('status?.watcherPaused'),
    detail: 'persisted tick + paused flag + 3-minute stale check + restart',
  };
});

check('OEM survival guide covers brands and stays honest', () => {
  const screen = read('src/screens/ResilienceScreen.tsx');
  return {
    ok:
      screen.includes("'Itel / Tecno / Infinix'") &&
      screen.includes("'Xiaomi / Redmi / POCO'") &&
      screen.includes("'Samsung'") &&
      screen.includes("'Oppo / Realme / OnePlus'") &&
      screen.includes("'Vivo / iQOO'") &&
      screen.includes("'Huawei / Honor'") &&
      screen.includes('not yet verified') &&
      screen.includes('Restart watcher') &&
      screen.includes('watcherStale(status)'),
    detail: 'per-brand steps + explicit unverified brands',
  };
});

check('Notification offers End and restores settings like in-app End', () => {
  const service = read(`${JAVA}/power/PowerService.kt`);
  const endBlock = service.slice(
    service.indexOf('private fun endFromNotification()'),
    service.indexOf('private fun startAutoSession('),
  );
  return {
    ok:
      service.includes('ACTION_END_SESSION') &&
      service.includes('PendingIntent.getService(') &&
      service.includes('endAction = true') &&
      service.includes('private fun endFromNotification()') &&
      endBlock.includes('Store.setAutoSuppressed(') &&
      endBlock.includes('Store.endSession(this)') &&
      endBlock.includes('PowerController.restore(this)') &&
      endBlock.includes('"session_ended_notification"'),
    detail: 'End action restores settings and refreshes the watcher',
  };
});

check('Allow prompt explains both choices and accessibility labels', () => {
  const blocker = read(`${JAVA}/blocker/BlockerService.kt`);
  return {
    ok:
      blocker.includes('Allow lets it open for') &&
      blocker.includes('Keep optimised sends it Home') &&
      blocker.includes('contentDescription = "Allow for') &&
      blocker.includes('contentDescription = "Keep optimised, send Home"') &&
      blocker.includes('Reopen the app anytime to Allow'),
    detail: 'clear choices, Home explanation, TalkBack labels',
  };
});

/* ------------------------------------------------------------------- SQL */
heading('Database rules');
const schema = read('supabase/migrations/001_schema.sql');
const hardening = read('supabase/migrations/002_security_hardening.sql');

const expectedTables = [
  'profiles',
  'devices',
  'sessions',
  'battery_samples',
  'diagnostic_logs',
  'source_snapshots',
  'source_files',
];
const rlsTables = (schema.match(/alter table public\.(\w+)\s+enable row level security/g) || [])
  .map(match => match.replace('alter table public.', '').replace(/\s+enable row level security/, ''));
const missingRls = expectedTables.filter(table => !rlsTables.includes(table));

check('Row level security is enabled on all seven tables', () => ({
  ok: missingRls.length === 0,
  detail: missingRls.length ? `missing: ${missingRls.join(', ')}` : `${rlsTables.length} tables`,
}));

check('One active session per device is enforced by a unique index', () => {
  return {
    ok:
      schema.includes('sessions_one_active_per_device') &&
      /create unique index[\s\S]{0,220}status = 'active'/.test(schema),
  };
});

check('Closed sessions cannot be reopened or rewritten', () => {
  return {
    ok:
      schema.includes('enforce_session_update') &&
      schema.includes('sessions_update_guard') &&
      /old\.status[\s\S]{0,80}<> 'active'/.test(schema),
  };
});

check('A completed session must carry an end level', () => {
  return {
    ok: /status = 'completed'[\s\S]{0,120}end_level is null/.test(schema),
  };
});

check('Private backup tables have no user policies and lose grants', () => {
  return {
    ok:
      hardening.includes('revoke all on public.source_snapshots') &&
      hardening.includes('revoke all on public.source_files') &&
      !/create policy[\s\S]{0,80}source_files/i.test(schema),
  };
});

check('rls_auto_enable is revoked from the public API', () => {
  return {ok: hardening.includes('rls_auto_enable') && hardening.includes('revoke all on function')};
});

check('Diagnostics payload guard rejects package fields', () => {
  return {
    ok:
      hardening.includes('guard_diagnostic_payload') &&
      hardening.includes("new.payload ? 'package'"),
  };
});

check('Security script covers at least fifteen live checks', () => {
  const script = read('supabase/tests/security-checks.mjs');
  const count = (script.match(/\n\s+check\(/g) || []).length;
  return {ok: count >= 15, detail: `${count} checks`};
});

/* --------------------------------------------------------------- preview */
heading('Preview');
const preview = read('preview/index.html');
check('Preview contains all five v8 screens', () => {
  const ids = ['setup', 'paywall', 'active', 'diagnostics', 'summary'].filter(id =>
    preview.includes(`id="screen-${id}"`),
  );
  return {ok: ids.length === 5, detail: `${ids.length} screens`};
});

check('Preview makes no network requests', () => {
  const external = /(src|href)\s*=\s*["']https?:/i.test(preview);
  const fetchCall = /\bfetch\s*\(|XMLHttpRequest|new\s+WebSocket/.test(preview);
  const remoteFont = /@import\s+url\(\s*["']?https?:/i.test(preview);
  return {
    ok: !external && !fetchCall && !remoteFont,
    detail: external || fetchCall || remoteFont ? 'an external resource is referenced' : 'self-contained',
  };
});

check('Preview keeps the counts-only privacy copy and honest promise', () => {
  const flat = preview.replace(/\s+/g, ' ');
  return {
    ok:
      flat.includes('never records app names') &&
      flat.includes('Counts only') &&
      flat.includes('No app can promise ten hours'),
  };
});

check('Preview simulates auto-start, the unused prompt, policy and upload', () => {
  return {
    ok:
      preview.includes('Simulate drop to 30%') &&
      preview.includes('Simulate drop to 28%') &&
      preview.includes('auto_wait_below_30') &&
      preview.includes('never starts below 30%') &&
      preview.includes('Simulate unused app') &&
      preview.includes('id="prompt-overlay"') &&
      preview.includes('prompt-allow') &&
      preview.includes('prompt-deny') &&
      preview.includes('policyFor') &&
      preview.includes('sendLog') &&
      preview.includes('Shown by Google Play') &&
      preview.includes('30-day free trial') &&
      preview.includes('Google AdMob') &&
      preview.includes('Offline preview') &&
      preview.includes('No allow list'),
  };
});

/* ------------------------------------------------------------ test plan */
heading('Test plan');
check('Workbook is a real zip with sheets', () => {
  const file = path.join(ROOT, 'optimizer-test-plan.xlsx');
  const buffer = readFileSync(file);
  const size = statSync(file).size;
  const zip = buffer[0] === 0x50 && buffer[1] === 0x4b;
  return {
    ok: zip && size > 10_000,
    detail: `${(size / 1024).toFixed(1)} KiB`,
  };
});

check('Builder produces six sheets and nine v8 tests', () => {
  const builder = read('test-plan/build_test_plan.py');
  const sheets = (builder.match(/title_row\(|header_row\(/g) || []).length;
  const tests = (builder.match(/"T[1-9]"/g) || []).length;
  return {
    ok: tests === 9 && sheets >= 6,
    detail: `${tests} tests, ${sheets} table headers`,
  };
});

check('Test plan covers v8 auto-start, prompt, trial/licence, ads and migration 003', () => {
  const builder = read('test-plan/build_test_plan.py');
  return {
    ok:
      /Auto-start at 30%/.test(builder) &&
      /Keep optimised/.test(builder) &&
      /Trial, payments-closed lockout and activation ad/.test(builder) &&
      /Payments are not open yet/.test(builder) &&
      /Google AdMob|interstitial/.test(builder) &&
      builder.includes('003_v8_unlimited_apps.sql') &&
      /10-hour|ten hour|ten-hour/i.test(builder),
  };
});

/* -------------------------------------------------------------- branding */
heading('App identity');
check('User-facing app name is QuickRecharge', () => {
  const strings = read('android/app/src/main/res/values/strings.xml');
  const appJson = read('app.json');
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  const boot = read('src/screens/BootScreen.tsx');
  const setup = read('src/screens/SetupGuide.tsx');
  const primary = read('src/screens/SetupScreen.tsx');
  const privacy = read('src/screens/PrivacyScreen.tsx');
  const summary = read('src/screens/SummaryScreen.tsx');
  return {
    ok:
      strings.includes('<string name="app_name">QuickRecharge</string>') &&
      strings.includes('<string name="accessibility_service_label">QuickRecharge app blocker</string>') &&
      appJson.includes('"displayName": "QuickRecharge"') &&
      appJson.includes('"name": "Optimizer"') &&
      manifest.includes('android:label="QuickRecharge crash"') &&
      boot.includes('QUICKRECHARGE') &&
      setup.includes('QuickRecharge app blocker') &&
      primary.includes('QuickRecharge / V8') &&
      privacy.includes('QuickRecharge never collects') &&
      summary.includes('QuickRecharge result'),
    detail: 'QuickRecharge visible name; internal app/package identifiers unchanged',
  };
});

/* ------------------------------------------------------ stability safety */
heading('Stability and crash safety');
check('Crash screen never opens over another app from a background crash', () => {
  const app = read(`${JAVA}/MainApplication.kt`);
  const diag = read(`${JAVA}/Diag.kt`);
  const main = read(`${JAVA}/MainActivity.kt`);
  const handler = app.slice(
    app.indexOf('Thread.setDefaultUncaughtExceptionHandler'),
    app.indexOf('SoLoader.init'),
  );
  const recordBlock = diag.slice(
    diag.indexOf('fun recordCrash('),
    diag.indexOf('fun crashes('),
  );
  const guarded =
    app.includes('onActivityStarted') &&
    app.includes('onActivityStopped') &&
    app.includes('val appVisible = startedActivities > 0') &&
    handler.includes('if (appVisible) {') &&
    handler.indexOf('if (appVisible) {') < handler.indexOf('startActivity(intent)');
  return {
    ok:
      guarded &&
      app.includes('override val reactHost: ReactHost by lazy') &&
      recordBlock.includes('.commit()') &&
      !recordBlock.includes('.apply()') &&
      main.includes('setNeutralButton("Copy")') &&
      main.includes('ClipData.newPlainText'),
    detail: 'crash screen only while app visible; crash record committed before kill',
  };
});

check('Blocker service is crash-safe and deduplicates repeated foreground events', () => {
  const blocker = read(`${JAVA}/blocker/BlockerService.kt`);
  const gate = read(`${JAVA}/blocker/PromptGate.kt`);
  const gateTests = read(`${TEST}/blocker/PromptGateTest.kt`);
  const health = read('src/health.ts');
  return {
    ok:
      blocker.includes('handleAccessibilityEvent(event ?: return)') &&
      blocker.includes('blocker_event_failed') &&
      blocker.includes('blocker_connect_failed') &&
      blocker.includes('PromptGate.isNewForeground(lastForegroundPackage, packageName)') &&
      blocker.includes('lastForegroundPackage = packageName') &&
      blocker.includes('lastForegroundPackage = ""') &&
      blocker.includes('prompt_failed') &&
      gate.includes('fun isNewForeground') &&
      gateTests.includes('PromptGateTest') &&
      health.includes('blocker_event_failed') &&
      health.includes('App blocker ignored an event error'),
    detail: 'guarded events + same-package/screen-on dedup + JVM tests',
  };
});

check('Watcher service absorbs background failures instead of crashing', () => {
  const service = read(`${JAVA}/power/PowerService.kt`);
  const controller = read(`${JAVA}/power/AutoStartController.kt`);
  const health = read('src/health.ts');
  return {
    ok:
      service.includes('Diag.record(this, "watcher_create_failed")') &&
      service.includes('Diag.record(this@PowerService, "watcher_tick_failed")') &&
      service.includes('Diag.record(this, "watcher_command_failed")') &&
      service.includes('"watcher_check_failed"') &&
      controller.includes('watcher_check_failed') &&
      health.includes('Watcher could not start') &&
      health.includes('Watcher tick failed (retrying)'),
    detail: 'create, tick, command and policy checks are guarded',
  };
});

check('App blocker status requires Android global accessibility to be on', () => {
  const catalog = read(`${JAVA}/blocker/AppCatalog.kt`);
  const fn = catalog.slice(
    catalog.indexOf('fun isAccessibilityEnabled('),
    catalog.indexOf('fun isAlwaysAllowed('),
  );
  const managerCheck = fn.indexOf('!manager.isEnabled');
  const settingReturn = fn.indexOf('if (matchesSetting)');
  return {
    ok:
      managerCheck >= 0 &&
      managerCheck < settingReturn &&
      fn.includes('manager.isEnabled') &&
      fn.includes('getEnabledAccessibilityServiceList'),
    detail: 'disabled global accessibility never reports the blocker ON',
  };
});

/* ------------------------------------------------------------ website */
heading('Website pre-launch and support');
check('Website keeps honest pre-launch copy and Android-wide phone answer', () => {
  const html = read('website/index.html');
  const config = read('website/config.js');
  const faq = html.slice(html.indexOf('Which phones are supported?'), html.indexOf('How much does it cost?'));
  return {
    ok:
      html.includes('Make your battery') &&
      html.includes('10 hours longer') &&
      html.includes('Launching soon on') &&
      !html.includes('play.google.com/store') &&
      /Android phones running Android 8\.0 or newer, across all major brands/.test(faq) &&
      /Our own end-to-end testing so far is on Itel A673L \/ Android 15/.test(faq) &&
      html.includes('data-support-open') &&
      html.includes('name="quickreecharge-support"') &&
      html.includes('showing 30% battery') &&
      html.includes('/assets/setup-screen.webp?v=20261226') &&
      html.includes('/assets/prompt-screen.webp?v=20261226') &&
      /playStoreUrl: ""/.test(config) &&
      /supportEmail: ""/.test(config),
    detail: 'generic Android support copy, 30% generic phone, support triggers, pre-launch placeholders',
  };
});

check('Website CSP allows only same-origin chat/form calls and routes the function', () => {
  const headers = read('website/_headers');
  const redirects = read('website/_redirects');
  const csp = headers.split('\n').find((line) => line.includes('Content-Security-Policy')) || '';
  return {
    ok:
      csp.includes("default-src 'none'") &&
      csp.includes("connect-src 'self'") &&
      csp.includes("form-action 'self'") &&
      !csp.includes('unsafe-inline') &&
      !csp.includes('unsafe-eval') &&
      redirects.includes('/api/support-chat /.netlify/functions/support-chat 200'),
    detail: 'strict CSP with same-origin connect/form + /api/support-chat rewrite',
  };
});

check('Customer-service widget offers AI chat, quick answers and human handoff', () => {
  const app = read('website/app.js');
  const fn = read('website-functions/support-chat.js');
  const html = read('website/index.html');
  return {
    ok:
      app.includes('/api/support-chat') &&
      app.includes('localAnswer(') &&
      app.includes('Message a human') &&
      app.includes('quickreecharge-support') &&
      app.includes('share personal details') &&
      html.includes('data-support-open') &&
      fn.includes('OPENAI_BASE_URL') &&
      fn.includes('OPENAI_API_KEY') &&
      fn.includes('ai-gateway.kilo.ai') &&
      fn.includes('upstage/solar-mini-4-5-free') &&
      fn.includes('/chat/completions') &&
      fn.includes('never claim other brands or models were tested by us') &&
      fn.includes('MAX_BODY_BYTES') &&
      fn.includes('checkRateLimit') &&
      fn.includes('isAllowedOrigin') &&
      !/sk-[A-Za-z0-9]{16,}/.test(fn),
    detail: 'AI chat via AI Gateway or keyless public fallback, local FAQ fallback, form fallback and abuse limits',
  };
});

check('Privacy and terms pages describe website support chat and form honestly', () => {
  const privacy = read('website/privacy.html');
  const terms = read('website/terms.html');
  return {
    ok:
      privacy.includes('Website customer service') &&
      privacy.includes('Kilo AI Gateway') &&
      privacy.includes('Upstage') &&
      privacy.includes("Netlify's AI Gateway") &&
      privacy.includes('Netlify Forms') &&
      privacy.includes('data-support-open') &&
      !privacy.includes('A support contact will be published with the Google Play listing before launch.') &&
      terms.includes('Message a human') &&
      terms.includes('data-support-open') &&
      terms.includes('privacy policy') &&
      terms.includes('Last updated: 25 Dec 2026'),
    detail: 'website chat/form disclosures + customer-service link on both legal pages',
  };
});

check('Website deploy and live verifier cover functions, chat, CSP and generic OG', () => {
  const deploy = read('tools/deploy-website.py');
  const verify = read('tools/verify-website-live.py');
  const headers = read('website/_headers');
  return {
    ok:
      deploy.includes('website-functions') &&
      deploy.includes('required_functions') &&
      deploy.includes('runtime=js') &&
      verify.includes('/api/support-chat') &&
      verify.includes('--check-chat') &&
      verify.includes("connect-src 'self'") &&
      verify.includes('showing 30% battery') &&
      headers.includes("connect-src 'self'"),
    detail: 'digest deploy uploads function zip; live checks cover chat route and 30% visual',
  };
});

/* ---------------------------------------------------------------- README */
heading('Documentation');
check('README states the honest limits and the setup command', () => {
  const readme = read('README.md');
  return {
    ok:
      readme.includes('node setup.js') &&
      /ten hours|10 hours/i.test(readme) &&
      /not verified|unverified|not been run on a (real )?phone|has not been run on a phone/i.test(readme),
  };
});

check('README explains v8 rules, migrations 001-003 and the security script', () => {
  const readme = read('README.md');
  const ok =
    readme.includes('001_schema.sql') &&
    readme.includes('002_security_hardening.sql') &&
    readme.includes('003_v8_unlimited_apps.sql') &&
    readme.includes('security-checks.mjs') &&
    /auto-start/i.test(readme) &&
    /recent/i.test(readme) &&
    /one-time/i.test(readme) &&
    !/Pick up to \*\*six apps\*\*/i.test(readme);
  return {ok};
});

/* ---------------------------------------------------------------- summary */
const failed = results.filter(result => !result.ok && !result.warning);
const warned = results.filter(result => result.warning && !result.ok);
const passed = results.filter(result => result.ok).length;

process.stdout.write('\n');
if (failed.length === 0) {
  process.stdout.write(
    `${lime(paint('1', 'PASS'))} ${passed} checks passed` +
      (warned.length ? `, ${warned.length} note${warned.length === 1 ? '' : 's'}` : '') +
      '\n',
  );
  process.stdout.write(
    `${dim('Kotlin still needs a JDK, and the only real proof is the phone test plan.')}\n`,
  );
} else {
  process.stdout.write(
    `${red(paint('1', `${failed.length} check${failed.length === 1 ? '' : 's'} failed`))}\n`,
  );
  failed.forEach(result => process.stdout.write(`  ${red('×')} ${result.section}: ${result.name}\n`));
  process.exitCode = 1;
}
