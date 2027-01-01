#!/usr/bin/env node
/**
 * QuickRecharge / Power Mode - one command setup.
 *
 *   node setup.js
 *   node setup.js --supabase-url https://abcd.supabase.co --supabase-key sb_publishable_xxx
 *
 * It does, in order:
 *   1. checks Node, writes the Supabase config, installs npm libraries
 *   2. finds the Android SDK and JDK, writes android/local.properties
 *   3. (optional) builds and installs the debug app
 *   4. (optional) configures the connected phone over adb
 *
 * Nothing here needs sudo and nothing writes the service_role key.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const {spawnSync, spawn} = require('child_process');
const http = require('http');

const ROOT = __dirname;
const ANDROID = path.join(ROOT, 'android');
const PKG = 'com.quickrecharge.app';
const ACCESSIBILITY_COMPONENT =
  'com.quickrecharge.app/com.optimizer.blocker.BlockerService';
const MIN_NODE_MAJOR = 18;

const c = {
  reset: '\u001b[0m',
  dim: '\u001b[2m',
  bold: '\u001b[1m',
  lime: '\u001b[38;5;154m',
  orange: '\u001b[38;5;208m',
  red: '\u001b[31m',
  green: '\u001b[32m',
  yellow: '\u001b[33m',
  blue: '\u001b[36m',
};

const useColor = process.stdout.isTTY && !process.env.NO_COLOR;
function paint(code, text) {
  return useColor ? `${code}${text}${c.reset}` : text;
}
const say = (...parts) => console.log(...parts);
const step = text => say(`\n${paint(c.lime, '▸')} ${paint(c.bold, text)}`);
const ok = text => say(`  ${paint(c.green, '✓')} ${text}`);
const warn = text => say(`  ${paint(c.yellow, '!')} ${text}`);
const fail = text => say(`  ${paint(c.red, '×')} ${text}`);
const note = text => say(`  ${paint(c.dim, text)}`);

function parseArgs(argv) {
  const out = {
    url: process.env.SUPABASE_URL || null,
    key: process.env.SUPABASE_ANON_KEY || null,
    skipInstall: false,
    skipBuild: false,
    skipAdb: false,
    strictAccessibility: false,
    metro: true,
    device: null,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = () => {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) {
        throw new Error(`${arg} needs a value`);
      }
      i += 1;
      return value;
    };
    switch (arg) {
      case '--supabase-url':
        out.url = next();
        break;
      case '--supabase-key':
        out.key = next();
        break;
      case '--device':
        out.device = next();
        break;
      case '--skip-install':
        out.skipInstall = true;
        break;
      case '--skip-build':
        out.skipBuild = true;
        break;
      case '--skip-adb':
      case '--no-adb':
        out.skipAdb = true;
        break;
      case '--no-metro':
        out.metro = false;
        break;
      case '--strict-accessibility':
        out.strictAccessibility = true;
        break;
      case '--help':
      case '-h':
        out.help = true;
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }
  return out;
}

function printHelp() {
  say(`
${paint(c.lime, 'QuickRecharge setup')}

  node setup.js [options]

Options
  --supabase-url <url>    https://<project-ref>.supabase.co
  --supabase-key <key>    Publishable / anon key (never service_role)
  --device <serial>       Pick a phone when several are attached
  --skip-install          Do not run npm install
  --skip-build            Do not build or install the APK
  --skip-adb              Do not touch the connected phone
  --no-metro              Do not start the Metro bundler
  --strict-accessibility  Also enable optional strict app blocking over adb
  -h, --help              This text

Environment variables SUPABASE_URL and SUPABASE_ANON_KEY work too.
`);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: options.cwd || ROOT,
    stdio: options.capture ? 'pipe' : 'inherit',
    encoding: 'utf8',
    env: {...process.env, ...(options.env || {})},
    shell:
      process.platform === 'win32' && /\.(cmd|bat)$/i.test(command),
  });
  if (options.capture) {
    return {
      ok: result.status === 0,
      status: result.status,
      stdout: (result.stdout || '').trim(),
      stderr: (result.stderr || '').trim(),
    };
  }
  return {ok: result.status === 0, status: result.status};
}

function findOnPath(binary) {
  const result = run(
    process.platform === 'win32' ? 'where' : 'which',
    [binary],
    {capture: true},
  );
  if (!result.ok) {
    return null;
  }
  const first = result.stdout.split(/\r?\n/)[0];
  return first && fs.existsSync(first) ? first : null;
}

function isDir(target) {
  try {
    return fs.statSync(target).isDirectory();
  } catch {
    return false;
  }
}

function sdkCandidates() {
  const list = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    path.join(os.homedir(), 'Android', 'Sdk'),
    path.join(os.homedir(), 'Library', 'Android', 'sdk'),
    '/usr/local/lib/android/sdk',
    '/opt/android-sdk',
  ];
  if (process.env.LOCALAPPDATA) {
    list.push(path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk'));
  }
  return list.filter(Boolean);
}

function findAndroidSdk() {
  for (const candidate of sdkCandidates()) {
    if (!isDir(candidate)) {
      continue;
    }
    if (
      isDir(path.join(candidate, 'platform-tools')) ||
      isDir(path.join(candidate, 'platforms'))
    ) {
      return candidate;
    }
  }
  return null;
}

function adbPath(sdk) {
  if (sdk) {
    const local = path.join(
      sdk,
      'platform-tools',
      process.platform === 'win32' ? 'adb.exe' : 'adb',
    );
    if (fs.existsSync(local)) {
      return local;
    }
  }
  return findOnPath('adb');
}

function javaVersion() {
  const result = run('java', ['-version'], {capture: true});
  if (!result.ok) {
    return null;
  }
  const text = `${result.stdout}\n${result.stderr}`;
  const match = text.match(/version "(\d+)(?:\.(\d+))?/);
  if (!match) {
    return null;
  }
  return Number(match[1]) || null;
}

function validateSupabase(url, key) {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(url)) {
    throw new Error(
      'The Supabase URL should look like https://your-project-ref.supabase.co',
    );
  }
  if (!/^[A-Za-z0-9._-]+$/.test(key) || key.length < 40) {
    throw new Error(
      'That does not look like a publishable / anon key. Use the key from Project Settings > API (never service_role).',
    );
  }
  // Never allow a service-role JWT into the app bundle.
  if (key.startsWith('eyJ')) {
    let role = null;
    try {
      const payload = JSON.parse(
        Buffer.from(key.split('.')[1], 'base64').toString('utf8'),
      );
      role = payload.role ?? null;
    } catch {
      role = null;
    }
    if (role && role !== 'anon') {
      throw new Error(
        `That key has role "${role}". Use the anon or publishable key only.`,
      );
    }
  }
  return url.replace(/\/+$/, '');
}

function writeConfig(url, key) {
  const file = path.join(ROOT, 'src', 'config.ts');
  const source = fs.readFileSync(file, 'utf8');
  const next = source
    .replace(
      /export const SUPABASE_URL = '[^']*';/,
      () => `export const SUPABASE_URL = '${url}';`,
    )
    .replace(
      /export const SUPABASE_ANON_KEY = '[^']*';/,
      () => `export const SUPABASE_ANON_KEY = '${key}';`,
    );
  if (next === source) {
    warn('src/config.ts already had those values (or the pattern changed).');
    return;
  }
  fs.writeFileSync(file, next);
  ok('Wrote the Supabase URL and publishable key into src/config.ts');
}

function ensureLocalProperties(sdk) {
  const file = path.join(ANDROID, 'local.properties');
  const escaped = sdk.replace(/\\/g, '\\\\');
  const content = `# Generated by setup.js. Never commit this file.\nsdk.dir=${escaped}\n`;
  if (fs.existsSync(file)) {
    const current = fs.readFileSync(file, 'utf8');
    if (current.includes(`sdk.dir=${escaped}`)) {
      ok('android/local.properties already points at the SDK');
      return;
    }
  }
  fs.writeFileSync(file, content);
  ok(`android/local.properties -> ${sdk}`);
}

function chmodGradlew() {
  if (process.platform === 'win32') {
    return;
  }
  try {
    fs.chmodSync(path.join(ANDROID, 'gradlew'), 0o755);
    ok('gradlew is executable');
  } catch {
    warn('Could not chmod android/gradlew. Run: chmod +x android/gradlew');
  }
}

function adb(sdk, args, capture = false) {
  const binary = adbPath(sdk);
  if (!binary) {
    return {ok: false, stdout: '', stderr: 'adb not found'};
  }
  return run(binary, args, {capture});
}

function listDevices(sdk) {
  const result = adb(sdk, ['devices'], true);
  if (!result.ok) {
    return [];
  }
  return result.stdout
    .split(/\r?\n/)
    .slice(1)
    .map(line => line.trim())
    .filter(line => line.endsWith('\tdevice'))
    .map(line => line.split('\t')[0])
    .filter(Boolean);
}

function currentAccessibility(sdk, serial) {
  const prefix = serial ? ['-s', serial] : [];
  const result = adb(
    sdk,
    [...prefix, 'shell', 'settings', 'get', 'secure', 'enabled_accessibility_services'],
    true,
  );
  if (!result.ok) {
    return '';
  }
  const value = result.stdout.trim();
  return value === 'null' ? '' : value;
}

function configurePhone(sdk, serial, strictAccessibility = false) {
  const prefix = serial ? ['-s', serial] : [];
  const shell = args => adb(sdk, [...prefix, 'shell', ...args], true);

  const model = shell(['getprop', 'ro.product.model']);
  const android = shell(['getprop', 'ro.build.version.release']);
  ok(`Phone: ${model.stdout || 'unknown'} / Android ${android.stdout || '?'}`);

  // The app must be installed before the next three commands mean anything.
  const installed = shell(['pm', 'path', PKG]);
  if (!installed.ok || !installed.stdout.includes('package:')) {
    warn(
      `The app is not installed yet (${PKG}). Build it, then run: node setup.js --skip-install`,
    );
    return;
  }

  const grant = shell([
    'pm',
    'grant',
    PKG,
    'android.permission.POST_NOTIFICATIONS',
  ]);
  if (grant.ok) {
    ok('Notification permission granted');
  } else {
    note('Notifications: Android asked, or this version predates the permission.');
  }

  const idle = shell([
    'dumpsys',
    'deviceidle',
    'whitelist',
    `+${PKG}`,
  ]);
  if (idle.ok) {
    ok('Battery optimisation exemption requested');
  } else {
    warn('Could not add the battery exemption over adb. Use the in-app Fix button.');
  }

  let write = shell(['appops', 'set', PKG, 'WRITE_SETTINGS', 'allow']);
  if (!write.ok) {
    write = shell(['appops', 'set', PKG, 'android:write_settings', 'allow']);
  }
  if (write.ok) {
    ok('Screen-control permission (WRITE_SETTINGS) granted');
  } else {
    warn(
      'Could not grant "modify system settings" over adb. Use the in-app Fix button.',
    );
  }

  // Safe mode is the default and needs no accessibility service. Only touch
  // Android Accessibility when the developer explicitly opts into strict mode.
  if (!strictAccessibility) {
    note(
      'Safe mode needs no accessibility. Skipped enabling the app blocker; pass --strict-accessibility to enable optional strict app blocking over adb.',
    );
    return;
  }

  // Never replace other accessibility services the user relies on.
  const existing = currentAccessibility(sdk, serial);
  const parts = existing
    .split(':')
    .map(item => item.trim())
    .filter(Boolean);
  if (!parts.includes(ACCESSIBILITY_COMPONENT)) {
    parts.push(ACCESSIBILITY_COMPONENT);
    const joined = parts.join(':');
    const writeServices = shell([
      'settings',
      'put',
      'secure',
      'enabled_accessibility_services',
      joined,
    ]);
    const enable = shell([
      'settings',
      'put',
      'secure',
      'accessibility_enabled',
      '1',
    ]);
    if (writeServices.ok && enable.ok) {
      ok('QuickRecharge app blocker enabled in Accessibility');
      note('Existing accessibility services were kept.');
    } else {
      warn(
        'Could not enable Accessibility over adb. Open Settings > Accessibility > Installed apps > QuickRecharge.',
      );
    }
  } else {
    ok('QuickRecharge app blocker was already enabled');
  }

  note(
    'Some phones still need "Allow restricted settings" for the accessibility toggle.',
  );
}

function startMetro() {
  const logPath = path.join(ROOT, '.metro.log');
  let out = 'ignore';
  try {
    out = fs.openSync(logPath, 'a');
  } catch {
    // Keep ignore.
  }
  const binary = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const child = spawn(binary, ['start'], {
    cwd: ROOT,
    detached: true,
    stdio: ['ignore', out, out],
    env: {...process.env, CI: '1'},
  });
  child.unref();
  ok(`Metro starting in the background (log: ${path.basename(logPath)})`);
  return waitForMetro(45_000);
}

function waitForMetro(timeoutMs) {
  const started = Date.now();
  return new Promise(resolve => {
    const probe = () => {
      const request = http.get(
        'http://localhost:8081/status',
        {timeout: 1500},
        response => {
          response.resume();
          if (response.statusCode === 200) {
            ok('Metro is answering on port 8081');
            resolve(true);
            return;
          }
          retry();
        },
      );
      request.on('error', retry);
      request.on('timeout', () => {
        request.destroy();
        retry();
      });
    };
    const retry = () => {
      if (Date.now() - started > timeoutMs) {
        warn('Metro did not answer in time. Run "npm start" in another terminal.');
        resolve(false);
        return;
      }
      setTimeout(probe, 1500);
    };
    probe();
  });
}

function setReverse(sdk, serial) {
  const prefix = serial ? ['-s', serial] : [];
  const result = adb(sdk, [...prefix, 'reverse', 'tcp:8081', 'tcp:8081'], true);
  if (result.ok) {
    ok('Metro port forwarded over USB (adb reverse)');
  } else {
    warn(
      'Could not forward Metro over USB. Keep the phone and laptop on the same Wi-Fi, ' +
        'or run: adb reverse tcp:8081 tcp:8081',
    );
  }
}

function launchApp(sdk, serial) {
  const prefix = serial ? ['-s', serial] : [];
  const result = adb(
    sdk,
    [...prefix, 'shell', 'monkey', '-p', PKG, '-c', 'android.intent.category.LAUNCHER', '1'],
    true,
  );
  if (result.ok) {
    ok('QuickRecharge launched on the phone');
  } else {
    note('Open QuickRecharge from the phone launcher.');
  }
}

function banner() {
  say(`
${paint(c.lime, '  ↯  OPTIMIZER')}  ${paint(c.dim, '/ POWER MODE / SETUP V7')}
${paint(c.dim, '  --------------------------------------------------')}
`);
}

async function main() {
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (error) {
    fail(error.message);
    printHelp();
    process.exitCode = 1;
    return;
  }
  if (args.help) {
    printHelp();
    return;
  }

  banner();

  // 1. Node -----------------------------------------------------------------
  step('Node');
  const major = Number(process.versions.node.split('.')[0]);
  if (major < MIN_NODE_MAJOR) {
    fail(`Node ${process.versions.node}. Use Node ${MIN_NODE_MAJOR} or newer.`);
    process.exitCode = 1;
    return;
  }
  ok(`Node ${process.versions.node}`);

  // 2. Supabase config ------------------------------------------------------
  if (args.url || args.key) {
    step('Supabase');
    if (!args.url || !args.key) {
      warn('Give both --supabase-url and --supabase-key, or neither.');
    } else {
      try {
        const url = validateSupabase(args.url, args.key);
        writeConfig(url, args.key);
        note('The key is publishable. Database rules still do the real work.');
      } catch (error) {
        fail(error.message);
        process.exitCode = 1;
        return;
      }
    }
  } else {
    note(
      'Cloud sync stays off until you pass --supabase-url and --supabase-key. ' +
        'The app still works offline.',
    );
  }

  // 3. npm install ----------------------------------------------------------
  step('JavaScript libraries');
  const hasModules = isDir(path.join(ROOT, 'node_modules'));
  if (args.skipInstall) {
    warn('Skipped npm install (--skip-install)');
  } else if (hasModules) {
    ok('node_modules already exists; running npm install to stay in sync');
    const install = run(
      process.platform === 'win32' ? 'npm.cmd' : 'npm',
      ['install', '--no-audit', '--no-fund'],
    );
    if (!install.ok) {
      fail('npm install failed. Read the output above.');
      process.exitCode = 1;
      return;
    }
    ok('Libraries installed');
  } else {
    note('First run: this downloads React Native and takes a few minutes.');
    const install = run(
      process.platform === 'win32' ? 'npm.cmd' : 'npm',
      ['install', '--no-audit', '--no-fund'],
    );
    if (!install.ok) {
      fail('npm install failed. Read the output above.');
      process.exitCode = 1;
      return;
    }
    ok('Libraries installed');
  }

  // 4. Android SDK / JDK ----------------------------------------------------
  step('Android toolchain');
  const sdk = findAndroidSdk();
  const java = javaVersion();
  if (java == null) {
    warn('Java not found. Install JDK 17 and put it on PATH.');
  } else if (java < 17) {
    warn(`Java ${java} found. React Native 0.81 needs JDK 17.`);
  } else {
    ok(`JDK ${java}`);
  }

  if (sdk) {
    ok(`Android SDK: ${sdk}`);
    const platform = path.join(sdk, 'platforms', 'android-35');
    if (!isDir(platform)) {
      warn(
        'platforms/android-35 is missing. Install it with Android Studio, or: ' +
          'sdkmanager "platforms;android-35" "build-tools;35.0.0"',
      );
    }
    ensureLocalProperties(sdk);
  } else {
    warn(
      'Android SDK not found. Install Android Studio, then set ANDROID_HOME. ' +
        'Setup can continue but the APK cannot be built yet.',
    );
  }
  chmodGradlew();

  // 5. Build and install ----------------------------------------------------
  const canBuild = Boolean(sdk) && java != null && java >= 17;
  let devices = [];
  if (!args.skipAdb) {
    devices = listDevices(sdk);
    if (devices.length > 1 && !args.device) {
      warn(`Several phones attached: ${devices.join(', ')}`);
      warn('Pick one with --device <serial>. Adb setup skipped.');
    }
  }

  step('Build');
  if (args.skipBuild) {
    warn('Skipped the build (--skip-build)');
  } else if (!canBuild) {
    warn('Build skipped until the JDK and Android SDK are installed.');
    note('Then run: node setup.js --skip-install');
  } else {
    const wrapper = path.join(
      ANDROID,
      process.platform === 'win32' ? 'gradlew.bat' : 'gradlew',
    );
    note('Building the debug APK. The first build downloads Gradle.');
    const build = run(wrapper, ['installDebug'], {cwd: ANDROID});
    if (!build.ok) {
      fail('The build failed. The message above says which file needs fixing.');
      process.exitCode = 1;
      return;
    }
    ok('Debug APK installed');
  }

  // 6. Phone configuration --------------------------------------------------
  if (!args.skipAdb && devices.length === 1) {
    step('Phone');
    configurePhone(sdk, devices[0], args.strictAccessibility);
  } else if (!args.skipAdb && devices.length > 1 && args.device) {
    step('Phone');
    if (devices.includes(args.device)) {
      configurePhone(sdk, args.device, args.strictAccessibility);
    } else {
      warn(`Phone ${args.device} is not attached.`);
    }
  } else if (!args.skipAdb) {
    step('Phone');
    warn(
      'No phone detected. Plug it in with USB debugging on, then run: ' +
        'node setup.js --skip-install --skip-build',
    );
  }

  // 7. Metro + launch -------------------------------------------------------
  if (!args.skipBuild && !args.skipAdb && devices.length >= 1 && args.metro) {
    step('Start');
    const serial = args.device || devices[0];
    const metroOk = await startMetro();
    if (metroOk) {
      setReverse(sdk, serial);
      launchApp(sdk, serial);
    }
  }

  say(`
${paint(c.lime, '  Ready.')}

  ${paint(c.bold, 'Next:')} open the QuickRecharge app on the phone.
  1. Allow screen control, background running and notifications (safe mode).
  2. Open QuickRecharge once so the 30% watcher starts. Power Mode then starts
     itself at 30%; there is no app list to pick.
  3. Optional advanced: turn on Strict app blocking in the app and enable
     Android accessibility only if you want Allow / Keep prompts.

  ${paint(c.dim, 'Debug builds bypass the licence gate for testing. Release builds stay locked until a payment provider is connected.')}
  ${paint(c.dim, 'Then follow optimizer-test-plan.xlsx.')}
  ${paint(c.dim, 'Offline log sharing and cloud sync are explained in README.md.')}
`);
}

main().catch(error => {
  fail(error && error.stack ? error.stack : String(error));
  process.exitCode = 1;
});
