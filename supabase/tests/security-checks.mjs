#!/usr/bin/env node
/**
 * Live security and retry checks against the real Supabase project.
 *
 *   SUPABASE_URL=https://xxxx.supabase.co \
 *   SUPABASE_ANON_KEY=... \
 *   node supabase/tests/security-checks.mjs
 *
 * Optional: SUPABASE_SERVICE_ROLE_KEY=... so the two temporary anonymous
 * users (and their rows) are deleted afterwards. The service role key is
 * only read from the environment and never printed.
 *
 * It creates two throw-away anonymous users. Run it on a development project,
 * not on production data.
 */

import {randomUUID} from 'node:crypto';
import process from 'node:process';

const URL_BASE = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const ANON = process.env.SUPABASE_ANON_KEY || '';
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const TARGET = 300;

const c = {
  reset: '\u001b[0m',
  dim: '\u001b[2m',
  green: '\u001b[32m',
  red: '\u001b[31m',
  yellow: '\u001b[33m',
  lime: '\u001b[38;5;154m',
  bold: '\u001b[1m',
};

function log(text) {
  process.stdout.write(`${text}\n`);
}
function pass(name, detail = '') {
  log(`  ${c.green}PASS${c.reset}  ${name}${detail ? ` ${c.dim}(${detail})${c.reset}` : ''}`);
}
function fail(name, detail = '') {
  log(`  ${c.red}FAIL${c.reset}  ${name}${detail ? ` ${c.dim}(${detail})${c.reset}` : ''}`);
}
function skip(name, detail = '') {
  log(`  ${c.yellow}SKIP${c.reset}  ${name}${detail ? ` ${c.dim}(${detail})${c.reset}` : ''}`);
}

async function request(route, options = {}) {
  const key = options.service ? SERVICE : ANON;
  const headers = {
    apikey: key,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  } else if (options.service) {
    headers.Authorization = `Bearer ${key}`;
  }
  if (options.prefer) {
    headers.Prefer = options.prefer;
  }
  const response = await fetch(`${URL_BASE}${route}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: AbortSignal.timeout(options.timeoutMs ?? 20_000),
  });
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = {message: text.slice(0, 400)};
    }
  }
  return {status: response.status, ok: response.ok, data};
}

function detailOf(response) {
  if (!response.data) {
    return `HTTP ${response.status}`;
  }
  return `${response.status} ${response.data.code ?? response.data.message ?? ''}`.trim();
}

async function signInAnonymously() {
  const response = await request('/auth/v1/signup', {
    method: 'POST',
    body: {data: {}, gotrue_meta_security: {}},
  });
  if (!response.ok || !response.data?.access_token || !response.data?.user?.id) {
    throw new Error(
      `Anonymous sign-in failed (${detailOf(response)}). Is Anonymous sign-ins enabled in Auth settings?`,
    );
  }
  return {
    token: response.data.access_token,
    userId: response.data.user.id,
  };
}

async function createDevice(user, label) {
  const installationId = `check-${label}-${randomUUID()}`;
  // Match the app's registration path: insert if new, read back on repeat.
  // A merge-duplicates upsert would need table-wide UPDATE and fail 42501.
  const response = await request(
    '/rest/v1/devices?on_conflict=owner_id,installation_id&select=id',
    {
      method: 'POST',
      token: user.token,
      body: {
        owner_id: user.userId,
        installation_id: installationId,
        platform: 'android',
        brand: 'Check',
        model: label,
        os_version: 'test',
        last_seen: new Date().toISOString(),
      },
      prefer: 'resolution=ignore-duplicates,return=representation',
    },
  );
  if (!response.ok || !Array.isArray(response.data) || !response.data[0]?.id) {
    throw new Error(`Could not create device: ${detailOf(response)}`);
  }
  return {id: response.data[0].id, installationId, userId: user.userId};
}

async function createSession(user, deviceId, id, overrides = {}) {
  // Match the app: only id conflicts are ignored, so a second active session
  // still hits the one-active-per-device unique index and returns 409.
  return request('/rest/v1/sessions?on_conflict=id&select=id,status,allowed_app_count', {
    method: 'POST',
    token: user.token,
    body: {
      id,
      device_id: deviceId,
      status: 'active',
      started_at: new Date().toISOString(),
      ended_at: null,
      start_level: 80,
      end_level: null,
      target_minutes: TARGET,
      allowed_app_count: 3,
      ...overrides,
    },
    prefer: 'resolution=ignore-duplicates,return=representation',
  });
}

async function closeSession(user, id, status = 'completed', endLevel = 50) {
  return request(`/rest/v1/sessions?id=eq.${id}&status=eq.active`, {
    method: 'PATCH',
    token: user.token,
    body: {
      status,
      ended_at: new Date().toISOString(),
      end_level: status === 'completed' ? endLevel : null,
    },
    prefer: 'return=minimal',
  });
}

async function run() {
  if (!URL_BASE || !ANON) {
    throw new Error('Set SUPABASE_URL and SUPABASE_ANON_KEY.');
  }
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(URL_BASE)) {
    throw new Error('SUPABASE_URL must be https://<ref>.supabase.co');
  }
  if (SERVICE && !SERVICE.startsWith('eyJ') && !SERVICE.startsWith('sb_secret_')) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY does not look like a service key.');
  }

  log(`\n${c.lime}▸${c.reset} ${c.bold}Optimizer security checks${c.reset}`);
  log(`${c.dim}${URL_BASE}${c.reset}`);
  if (SERVICE) {
    log(`${c.dim}service role available: temporary users will be removed${c.reset}`);
  } else {
    log(`${c.dim}no service role: temporary users stay until you delete them${c.reset}`);
  }

  const results = [];
  const check = (name, ok, detail) => {
    results.push({name, ok});
    if (ok) {
      pass(name, detail);
    } else {
      fail(name, detail);
    }
  };

  let userA = null;
  let userB = null;
  let deviceA = null;
  let deviceB = null;

  try {
    userA = await signInAnonymously();
    check('1. Anonymous sign-in returns a real session', true, userA.userId.slice(0, 8));

    const unauthenticated = await request('/rest/v1/devices?select=id&limit=1');
    check(
      '2. REST without a user token is refused',
      unauthenticated.status === 401 || unauthenticated.status === 403,
      detailOf(unauthenticated),
    );

    userB = await signInAnonymously();
    deviceB = await createDevice(userB, 'B');
    deviceA = await createDevice(userA, 'A');

    const otherDevices = await request(
      `/rest/v1/devices?id=eq.${deviceB.id}&select=id,owner_id`,
      {token: userA.token},
    );
    check(
      "3. A user cannot read another user's device",
      otherDevices.ok && Array.isArray(otherDevices.data) && otherDevices.data.length === 0,
      detailOf(otherDevices),
    );

    const repeat = await request(
      '/rest/v1/devices?on_conflict=owner_id,installation_id&select=id',
      {
        method: 'POST',
        token: userA.token,
        body: {
          owner_id: userA.userId,
          installation_id: deviceA.installationId,
          platform: 'android',
          brand: 'Check',
          model: 'A',
          os_version: 'test',
          last_seen: new Date().toISOString(),
        },
        prefer: 'resolution=ignore-duplicates,return=representation',
      },
    );
    const refresh = await request(`/rest/v1/devices?id=eq.${deviceA.id}&select=id`, {
      method: 'PATCH',
      token: userA.token,
      body: {
        brand: 'Check',
        model: 'A',
        os_version: 'test',
        last_seen: new Date().toISOString(),
      },
      prefer: 'return=representation',
    });
    const repeatRows = await request(
      `/rest/v1/devices?owner_id=eq.${userA.userId}&installation_id=eq.${deviceA.installationId}&select=id`,
      {token: userA.token},
    );
    const retryOk =
      repeat.ok &&
      Array.isArray(repeat.data) &&
      repeat.data.length === 0 &&
      refresh.ok &&
      Array.isArray(refresh.data) &&
      refresh.data[0]?.id === deviceA.id &&
      repeatRows.ok &&
      Array.isArray(repeatRows.data) &&
      repeatRows.data.length === 1;
    check(
      '3b. Device registration retry works without merge-duplicates',
      retryOk,
      detailOf(repeat),
    );

    const stolenDevice = await request('/rest/v1/devices', {
      method: 'POST',
      token: userA.token,
      body: {
        owner_id: userB.userId,
        installation_id: `stolen-${randomUUID()}`,
        platform: 'android',
      },
      prefer: 'return=minimal',
    });
    check(
      "4. A user cannot create a device for another owner",
      stolenDevice.status === 403 || stolenDevice.status === 401,
      detailOf(stolenDevice),
    );

    const crossSessionId = randomUUID();
    const crossSession = await createSession(userA, deviceB.id, crossSessionId);
    // 201 would mean RLS let it through. 400/401/403/404 all mean refused.
    check(
      "5. A user cannot write a session on another user's device",
      [400, 401, 403, 404].includes(crossSession.status),
      detailOf(crossSession),
    );

    const tooMany = await createSession(userA, deviceA.id, randomUUID(), {
      allowed_app_count: 501,
    });
    check(
      '6. The database rejects impossible recent-app counts above 500',
      tooMany.status === 400 || tooMany.status === 422,
      detailOf(tooMany),
    );

    const s1 = randomUUID();
    const first = await createSession(userA, deviceA.id, s1, {
      allowed_app_count: 7,
    });
    const acceptedSeven =
      first.ok &&
      Array.isArray(first.data) &&
      first.data[0]?.allowed_app_count === 7;
    check(
      '6b. v8 has no six-app cap: allowed_app_count 7 is accepted',
      acceptedSeven,
      detailOf(first),
    );

    const second = await createSession(userA, deviceA.id, randomUUID());
    check(
      '7. A device cannot have two active sessions',
      first.ok && (second.status === 409 || second.status === 400),
      detailOf(second),
    );

    const closed = await closeSession(userA, s1, 'completed', 50);
    const reopen = await request(
      `/rest/v1/sessions?id=eq.${s1}&status=eq.completed`,
      {
        method: 'PATCH',
        token: userA.token,
        body: {status: 'active', ended_at: null, end_level: null},
        prefer: 'return=minimal',
      },
    );
    check(
      '8. A closed session cannot be reopened',
      closed.ok && (reopen.status === 400 || reopen.status === 409),
      detailOf(reopen),
    );

    const s3 = randomUUID();
    const third = await createSession(userA, deviceA.id, s3);
    const identity = await request(`/rest/v1/sessions?id=eq.${s3}&status=eq.active`, {
      method: 'PATCH',
      token: userA.token,
      body: {start_level: 10},
      prefer: 'return=minimal',
    });
    check(
      '9. Session identity fields are immutable',
      third.ok && (identity.status === 400 || identity.status === 403),
      detailOf(identity),
    );

    const badComplete = await request(
      `/rest/v1/sessions?id=eq.${s3}&status=eq.active`,
      {
        method: 'PATCH',
        token: userA.token,
        body: {
          status: 'completed',
          ended_at: new Date().toISOString(),
          end_level: null,
        },
        prefer: 'return=minimal',
      },
    );
    check(
      '10. A completed session must carry an end level',
      third.ok && (badComplete.status === 400 || badComplete.status === 422),
      detailOf(badComplete),
    );
    await closeSession(userA, s3, 'completed', 42);

    const privateFiles = await request(
      '/rest/v1/source_files?select=path&limit=1',
      {token: userA.token},
    );
    const privateOk =
      (privateFiles.ok &&
        Array.isArray(privateFiles.data) &&
        privateFiles.data.length === 0) ||
      privateFiles.status === 401 ||
      privateFiles.status === 403;
    check(
      '11. Private source backups are not readable by the app',
      privateOk,
      detailOf(privateFiles),
    );

    const rpc = await request('/rest/v1/rpc/rls_auto_enable', {
      method: 'POST',
      token: userA.token,
      body: {},
    });
    check(
      '12. The rls_auto_enable helper is not callable from the API',
      rpc.status === 404 || rpc.status === 401 || rpc.status === 403,
      detailOf(rpc),
    );

    const smuggled = await request('/rest/v1/diagnostic_logs', {
      method: 'POST',
      token: userA.token,
      body: {
        id: randomUUID(),
        device_id: deviceA.id,
        session_id: null,
        payload: {event: 'test', count: 1, package: 'com.example.secret'},
        created_at: new Date().toISOString(),
      },
      prefer: 'return=minimal',
    });
    check(
      '13. Diagnostics reject app-name smuggling',
      smuggled.status === 400 || smuggled.status === 403,
      detailOf(smuggled),
    );

    const s5 = randomUUID();
    const insertOne = await createSession(userA, deviceA.id, s5);
    const insertTwo = await createSession(userA, deviceA.id, s5);
    const count = await request(
      `/rest/v1/sessions?id=eq.${s5}&select=id`,
      {token: userA.token},
    );
    const countOk =
      insertOne.ok &&
      insertTwo.ok &&
      Array.isArray(count.data) &&
      count.data.length === 1;
    check(
      '14. Retrying the same session id is idempotent',
      countOk,
      `rows=${Array.isArray(count.data) ? count.data.length : '?'}`,
    );
    await closeSession(userA, s5, 'completed', 44);
  } finally {
    // Best effort cleanup. Rows cascade from the devices.
    try {
      if (deviceA && userA) {
        await request(`/rest/v1/devices?id=eq.${deviceA.id}`, {
          method: 'DELETE',
          token: userA.token,
        });
      }
      if (deviceB && userB) {
        await request(`/rest/v1/devices?id=eq.${deviceB.id}`, {
          method: 'DELETE',
          token: userB.token,
        });
      }
      if (SERVICE) {
        for (const user of [userA, userB]) {
          if (!user) {
            continue;
          }
          await request(`/auth/v1/admin/users/${user.userId}`, {
            method: 'DELETE',
            service: true,
          });
        }
      }
    } catch (error) {
      log(`${c.yellow}Cleanup warning: ${error.message}${c.reset}`);
    }
  }

  const failed = results.filter(result => !result.ok);
  log('');
  if (failed.length === 0) {
    log(`${c.lime}${c.bold}All ${results.length} checks passed.${c.reset}`);
    return;
  }
  log(`${c.red}${c.bold}${failed.length} of ${results.length} checks failed.${c.reset}`);
  failed.forEach(result => log(`  - ${result.name}`));
  process.exitCode = 1;
}

run().catch(error => {
  log(`\n${c.red}security-checks: ${error.message}${c.reset}`);
  process.exitCode = 1;
});
