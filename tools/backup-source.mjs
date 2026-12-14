#!/usr/bin/env node
/**
 * Back up the source code into Supabase (private tables), with SHA-256
 * fingerprints so a restore can be checked byte for byte.
 *
 *   SUPABASE_URL=https://xxxx.supabase.co \
 *   SUPABASE_SERVICE_ROLE_KEY=... \
 *   node tools/backup-source.mjs --label v7
 *
 *   ... --verify v7        compare local files with the stored copy
 *   ... --dry-run          show what would be uploaded
 *
 * The service_role key stays on this machine. It is never written into the
 * app, the repo, the output or the snapshot itself.
 */

import {createHash} from 'node:crypto';
import {readdir, readFile, stat} from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const MAX_BYTES = 512 * 1024;
const TEXT_EXTENSIONS = new Set([
  '.bat',
  '.css',
  '.gradle',
  '.html',
  '.js',
  '.json',
  '.kt',
  '.md',
  '.mjs',
  '.properties',
  '.pro',
  '.py',
  '.sh',
  '.sql',
  '.ts',
  '.tsx',
  '.txt',
  '.xml',
  '.yml',
  '.yaml',
]);
const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.gradle',
  'build',
  'dist',
  '.idea',
  '.vscode',
  'preview-assets',
]);
const SKIP_FILES = new Set([
  'local.properties',
  'package-lock.json',
  '.metro.log',
  'optimizer-test-plan.xlsx',
]);
const MAX_FILES = 900;

function parseArgs(argv) {
  const out = {label: null, verify: null, dryRun: false, help: false};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--label') {
      out.label = argv[++i] ?? null;
    } else if (arg === '--verify') {
      out.verify = argv[++i] ?? null;
    } else if (arg === '--dry-run') {
      out.dryRun = true;
    } else if (arg === '--help' || arg === '-h') {
      out.help = true;
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return out;
}

function usage() {
  console.log(`
Back up the Optimizer source into Supabase.

  node tools/backup-source.mjs --label v7
  node tools/backup-source.mjs --verify v7
  node tools/backup-source.mjs --label v7 --dry-run

Environment
  SUPABASE_URL                 https://<ref>.supabase.co
  SUPABASE_SERVICE_ROLE_KEY    service_role key (local only)
`);
}

function credentials() {
  const url = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !key) {
    throw new Error(
      'Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY. The service_role key is local only.',
    );
  }
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) {
    throw new Error('SUPABASE_URL must be https://<ref>.supabase.co');
  }
  return {url, key};
}

async function api(url, key, route, options = {}) {
  const response = await fetch(`${url}${route}`, {
    method: options.method ?? 'GET',
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(options.prefer ? {Prefer: options.prefer} : {}),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: AbortSignal.timeout(options.timeoutMs ?? 30_000),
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
  if (!response.ok) {
    const detail =
      (data && (data.message || data.hint || data.code)) ||
      `HTTP ${response.status}`;
    throw new Error(`${route.split('?')[0]}: ${detail}`);
  }
  return data;
}

async function walk(dir, out = []) {
  let entries;
  try {
    entries = await readdir(dir, {withFileTypes: true});
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    const relative = path.relative(ROOT, full).split(path.sep).join('/');
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) {
        continue;
      }
      await walk(full, out);
      continue;
    }
    if (!entry.isFile() || SKIP_FILES.has(entry.name)) {
      continue;
    }
    if (entry.name.endsWith('.png') || entry.name.endsWith('.jar')) {
      continue;
    }
    if (entry.name.endsWith('.apk') || entry.name.endsWith('.aab')) {
      continue;
    }
    const extension = path.extname(entry.name).toLowerCase();
    if (!TEXT_EXTENSIONS.has(extension) && entry.name !== 'gradlew') {
      continue;
    }
    const info = await stat(full);
    if (info.size <= 0 || info.size > MAX_BYTES) {
      continue;
    }
    out.push({full, relative, bytes: info.size});
  }
  return out;
}

async function collect() {
  const files = await walk(ROOT);
  files.sort((a, b) => a.relative.localeCompare(b.relative));
  if (files.length > MAX_FILES) {
    throw new Error(`Refusing to upload ${files.length} files (cap ${MAX_FILES}).`);
  }
  return files;
}

async function readText(file) {
  const buffer = await readFile(file.full);
  if (buffer.includes(0)) {
    return null;
  }
  return buffer.toString('utf8');
}

function fingerprint(content) {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

async function loadFiles() {
  const candidates = await collect();
  const files = [];
  for (const candidate of candidates) {
    const content = await readText(candidate);
    if (content == null) {
      continue;
    }
    files.push({
      path: candidate.relative,
      content,
      sha256: fingerprint(content),
      bytes: Buffer.byteLength(content, 'utf8'),
    });
  }
  return files;
}

async function deleteStale(url, key, snapshotId, keepPaths) {
  const existing = await api(
    url,
    key,
    `/rest/v1/source_files?snapshot_id=eq.${snapshotId}&select=path`,
  );
  const keep = new Set(keepPaths);
  const stale = (Array.isArray(existing) ? existing : [])
    .map(row => row.path)
    .filter(item => !keep.has(item));
  for (let start = 0; start < stale.length; start += 40) {
    const chunk = stale.slice(start, start + 40);
    const filter = chunk.map(item => `"${item.replaceAll('"', '\\"')}"`).join(',');
    await api(
      url,
      key,
      `/rest/v1/source_files?snapshot_id=eq.${snapshotId}&path=in.(${encodeURIComponent(filter)})`,
      {method: 'DELETE'},
    );
  }
  return stale.length;
}

async function upload(label) {
  const {url, key} = credentials();
  const files = await loadFiles();
  const totalBytes = files.reduce((sum, file) => sum + file.bytes, 0);
  console.log(
    `Collected ${files.length} text files (${(totalBytes / 1024).toFixed(1)} KiB) for snapshot ${label}.`,
  );

  const snapshotRows = await api(
    url,
    key,
    '/rest/v1/source_snapshots?on_conflict=label&select=id,label,file_count',
    {
      method: 'POST',
      body: {label, file_count: files.length},
      prefer: 'resolution=merge-duplicates,return=representation',
    },
  );
  const snapshot = Array.isArray(snapshotRows) ? snapshotRows[0] : null;
  if (!snapshot?.id) {
    throw new Error('source_snapshots did not return an id.');
  }
  console.log(`Snapshot id: ${snapshot.id}`);

  const removed = await deleteStale(url, key, snapshot.id, files.map(f => f.path));
  if (removed > 0) {
    console.log(`Removed ${removed} stale files from the previous upload.`);
  }

  let uploaded = 0;
  for (let start = 0; start < files.length; start += 8) {
    const batch = files.slice(start, start + 8).map(file => ({
      snapshot_id: snapshot.id,
      path: file.path,
      sha256: file.sha256,
      content: file.content,
      bytes: file.bytes,
    }));
    await api(
      url,
      key,
      '/rest/v1/source_files?on_conflict=snapshot_id,path',
      {
        method: 'POST',
        body: batch,
        prefer: 'resolution=merge-duplicates,return=minimal',
      },
    );
    uploaded += batch.length;
    process.stdout.write(`\rUploaded ${uploaded}/${files.length}`);
  }
  process.stdout.write('\n');

  await api(url, key, `/rest/v1/source_snapshots?id=eq.${snapshot.id}`, {
    method: 'PATCH',
    body: {file_count: files.length},
    prefer: 'return=minimal',
  });
  console.log(`Done. ${files.length} files are stored under ${label}.`);
  console.log(`Verify with: node tools/backup-source.mjs --verify ${label}`);
}

async function verify(label) {
  const {url, key} = credentials();
  const rows = await api(
    url,
    key,
    `/rest/v1/source_snapshots?label=eq.${encodeURIComponent(label)}&select=id,label,file_count,created_at&limit=1`,
  );
  const snapshot = Array.isArray(rows) ? rows[0] : null;
  if (!snapshot) {
    throw new Error(`No snapshot named ${label}.`);
  }
  const storedRows = await api(
    url,
    key,
    `/rest/v1/source_files?snapshot_id=eq.${snapshot.id}&select=path,sha256,bytes&limit=1000`,
  );
  const stored = new Map(
    (Array.isArray(storedRows) ? storedRows : []).map(row => [row.path, row]),
  );
  const files = await loadFiles();
  const local = new Map(files.map(file => [file.path, file]));

  const missingRemote = [];
  const missingLocal = [];
  const changed = [];
  for (const file of files) {
    const remote = stored.get(file.path);
    if (!remote) {
      missingRemote.push(file.path);
    } else if (remote.sha256 !== file.sha256) {
      changed.push(file.path);
    }
  }
  for (const remotePath of stored.keys()) {
    if (!local.has(remotePath)) {
      missingLocal.push(remotePath);
    }
  }

  console.log(`Snapshot ${label} (${snapshot.id}), created ${snapshot.created_at}`);
  console.log(`Stored files: ${stored.size}; local files: ${local.size}`);
  if (missingRemote.length === 0 && missingLocal.length === 0 && changed.length === 0) {
    console.log('PASS: every file matches its SHA-256 fingerprint.');
    return;
  }
  if (missingRemote.length) {
    console.log(`Missing in Supabase (${missingRemote.length}):`);
    missingRemote.slice(0, 40).forEach(item => console.log(`  - ${item}`));
  }
  if (missingLocal.length) {
    console.log(`Stored but absent locally (${missingLocal.length}):`);
    missingLocal.slice(0, 40).forEach(item => console.log(`  - ${item}`));
  }
  if (changed.length) {
    console.log(`Fingerprint mismatch (${changed.length}):`);
    changed.slice(0, 40).forEach(item => console.log(`  - ${item}`));
  }
  process.exitCode = 1;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    usage();
    return;
  }
  if (args.verify) {
    await verify(args.verify);
    return;
  }
  const label = args.label || `v7-${new Date().toISOString().slice(0, 10)}`;
  if (!/^[A-Za-z0-9._-]{1,40}$/.test(label)) {
    throw new Error('Label must be 1-40 characters: letters, numbers, dot, dash, underscore.');
  }
  if (args.dryRun) {
    const files = await loadFiles();
    const total = files.reduce((sum, file) => sum + file.bytes, 0);
    console.log(`Would upload ${files.length} files (${(total / 1024).toFixed(1)} KiB) as ${label}:`);
    files.forEach(file => console.log(`  ${file.sha256.slice(0, 12)}  ${file.path}`));
    return;
  }
  await upload(label);
}

main().catch(error => {
  console.error(`backup-source: ${error.message}`);
  process.exitCode = 1;
});
