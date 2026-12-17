#!/usr/bin/env node
/**
 * Static consistency checks for the Optimizer project.
 *
 *   node tools/selfcheck.mjs
 *
 * This is the cheap guard against the project drifting apart: the JS bridge and
 * the Kotlin module must expose the same methods, the event names must match,
 * the 6-app limit must exist in all three layers, the database rules the client
 * relies on must still be in the migrations, and the preview must stay offline.
 *
 * It does not compile Kotlin or run the app. Use `npm run typecheck` for the
 * TypeScript pass, and the phone test plan for the only proof that matters.
 */

import {readFileSync, existsSync, statSync, readdirSync} from 'node:fs';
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

/* ------------------------------------------------------------------ files */
heading('Project files');
[
  ['package.json', 'package.json'],
  ['React Native entry', 'index.js'],
  ['App root', 'src/App.tsx'],
  ['Guided setup', 'src/screens/SetupGuide.tsx'],
  ['Controller', 'src/useOptimizer.ts'],
  ['Native bridge', 'src/native/Optimizer.ts'],
  ['Sync client', 'src/sync/SyncClient.ts'],
  ['Android manifest', 'android/app/src/main/AndroidManifest.xml'],
  ['Gradle wrapper', 'android/gradlew'],
  ['Gradle wrapper jar', 'android/gradle/wrapper/gradle-wrapper.jar'],
  ['Blocker service', 'android/app/src/main/java/com/optimizer/blocker/BlockerService.kt'],
  ['Power policy', 'android/app/src/main/java/com/optimizer/power/PowerPolicy.kt'],
  ['Unit tests', 'android/app/src/test/java/com/optimizer/power/PowerPolicyTest.kt'],
  ['Schema', 'supabase/migrations/001_schema.sql'],
  ['Hardening migration', 'supabase/migrations/002_security_hardening.sql'],
  ['Security checks', 'supabase/tests/security-checks.mjs'],
  ['Test plan builder', 'test-plan/build_test_plan.py'],
  ['Test plan', 'optimizer-test-plan.xlsx'],
  ['Preview', 'preview/index.html'],
  ['Setup', 'setup.js'],
  ['Source backup', 'tools/backup-source.mjs'],
  ['Read me', 'README.md'],
].forEach(([name, file]) => requireFile(name, file));

/* ---------------------------------------------------------------- package */
heading('Package and config');
check('package.json parses and has scripts', () => {
  const pkg = JSON.parse(read('package.json'));
  const missing = ['start', 'typecheck', 'check', 'test-plan', 'security-checks'].filter(
    key => !pkg.scripts?.[key],
  );
  if (missing.length) {
    throw new Error(`missing scripts: ${missing.join(', ')}`);
  }
  return {ok: true, detail: `v${pkg.version}`};
});

check('MAX_APPS is 6 and TARGET_MINUTES is 600', () => {
  const config = read('src/config.ts');
  const apps = Number((config.match(/MAX_APPS\s*=\s*(\d+)/) || [])[1]);
  const target = Number((config.match(/TARGET_MINUTES\s*=\s*(\d+)/) || [])[1]);
  return {
    ok: apps === 6 && target === 600,
    detail: `MAX_APPS=${apps}, TARGET_MINUTES=${target}`,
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
const kotlinModule = read('android/app/src/main/java/com/optimizer/OptimizerModule.kt');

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

check('Event names match: optimizerStatus and optimizerBlocked', () => {
  const controller = read('src/useOptimizer.ts');
  const ok =
    controller.includes("'optimizerStatus'") &&
    controller.includes("'optimizerBlocked'") &&
    kotlinModule.includes('"optimizerStatus"') &&
    read('android/app/src/main/java/com/optimizer/blocker/BlockerService.kt').includes(
      '"optimizerBlocked"',
    );
  return {ok};
});

check('Status payload has policy and permissions maps', () => {
  const status = kotlinModule.slice(kotlinModule.indexOf('private fun statusMap'));
  return {
    ok:
      status.includes('putMap(\n            "policy"') &&
      status.includes('putMap(\n            "permissions"'),
  };
});

/* ----------------------------------------------------------- six app rule */
heading('Limits and privacy');
check('The 6-app cap exists in JS, Kotlin and Postgres', () => {
  const js = read('src/native/Optimizer.ts').includes('.slice(0, 6)');
  const store = read('android/app/src/main/java/com/optimizer/Store.kt');
  const kotlin = store.includes('.take(6)');
  const sql = read('supabase/migrations/001_schema.sql').includes(
    'allowed_app_count between 1 and 6',
  );
  return {
    ok: js && kotlin && sql,
    detail: `JS ${js ? 'yes' : 'no'} / Kotlin ${kotlin ? 'yes' : 'no'} / SQL ${sql ? 'yes' : 'no'}`,
  };
});

check('Telemetry never carries app package names', () => {
  const sync = read('src/sync/SyncClient.ts');
  const wire = read('src/sync/supabase.ts');
  const bad = /allowed_apps|packageNames|package_name|allowedPackages/.test(sync + wire);
  return {ok: !bad, detail: bad ? 'a package list appears in the sync client' : 'counts only'};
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
  const diag = read('android/app/src/main/java/com/optimizer/Diag.kt');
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
    setup.includes("'com.optimizer/com.optimizer.blocker.BlockerService'");
  return {ok};
});

check('Setup forwards the Metro port over USB', () => {
  const setup = read('setup.js');
  return {
    ok: setup.includes("'reverse'") && setup.includes('tcp:8081'),
    detail: 'adb reverse tcp:8081',
  };
});

check('WRITE_SETTINGS and battery exemption are requested', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  return {
    ok:
      manifest.includes('android.permission.WRITE_SETTINGS') &&
      manifest.includes('android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS'),
  };
});

check('Foreground service is declared with a type', () => {
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  return {
    ok:
      manifest.includes('FOREGROUND_SERVICE') &&
      manifest.includes('android:foregroundServiceType='),
  };
});

check('Kotlin unit tests cover the policy', () => {
  const tests = read('android/app/src/test/java/com/optimizer/power/PowerPolicyTest.kt');
  const count = (tests.match(/@Test/g) || []).length;
  return {ok: count >= 10, detail: `${count} tests`};
});

check('Power restore path exists next to the apply path', () => {
  const controller = read('android/app/src/main/java/com/optimizer/power/PowerController.kt');
  return {
    ok:
      controller.includes('fun apply') &&
      controller.includes('fun restore') &&
      controller.includes('recoverIfNeeded'),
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
  .map(match => match.replace(/alter table public\./, '').replace(/\s+enable row level security/, ''));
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

check('Security script covers at least twelve live checks', () => {
  const script = read('supabase/tests/security-checks.mjs');
  const count = (script.match(/\n\s+check\(/g) || []).length;
  return {ok: count >= 12, detail: `${count} checks`};
});

/* --------------------------------------------------------------- preview */
heading('Preview');
const preview = read('preview/index.html');
check('Preview contains all five screens', () => {
  const ids = ['setup', 'picker', 'active', 'diagnostics', 'summary'].filter(id =>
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

check('Preview keeps the counts-only privacy copy', () => {
  const flat = preview.replace(/\s+/g, ' ');
  return {
    ok:
      flat.includes('never records app names') &&
      flat.includes('Counts only') &&
      flat.includes('No app can promise ten hours'),
  };
});

check('Preview includes a simulated block, policy and upload', () => {
  return {
    ok:
      preview.includes('Simulate blocked app') &&
      preview.includes('policyFor') &&
      preview.includes('sendLog'),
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

check('Builder produces six sheets and eight tests', () => {
  const builder = read('test-plan/build_test_plan.py');
  const sheets = (builder.match(/title_row\(|header_row\(/g) || []).length;
  const tests = (builder.match(/"T[1-8]"/g) || []).length;
  return {ok: tests === 8 && sheets >= 6, detail: `${tests} tests`};
});

/* ---------------------------------------------------------------- README */
heading('Documentation');
check('README states the honest limits and the setup command', () => {
  const readme = read('README.md');
  return {
    ok:
      readme.includes('node setup.js') &&
      /ten hours|10 hours/i.test(readme) &&
      /not verified|unverified|never been compiled|not been run on a (real )?phone/i.test(readme),
  };
});

check('README explains the migrations and the security script', () => {
  const readme = read('README.md');
  return {
    ok:
      readme.includes('001_schema.sql') &&
      readme.includes('002_security_hardening.sql') &&
      readme.includes('security-checks.mjs'),
  };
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
