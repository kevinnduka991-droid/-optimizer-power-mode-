/**
 * Runtime configuration.
 *
 * `node setup.js --supabase-url ... --supabase-key ...` rewrites the two
 * values below. The publishable/anon key is safe to ship inside the app: the
 * database rules (RLS) are the real protection. NEVER put the service_role
 * key here.
 *
 * When these placeholders are untouched the app still works fully offline;
 * only cloud sync is disabled (and says so in Diagnostics).
 */

export const SUPABASE_URL = 'https://YOUR-PROJECT-REF.supabase.co';
export const SUPABASE_ANON_KEY = 'YOUR-PUBLISHABLE-KEY';

/** The honest promise: steer towards five hours. */
export const TARGET_MINUTES = 600;

/** Kevin's real limit. Enforced here, in Kotlin and in Postgres. */
export const MAX_APPS = 6;

/** How often the UI refreshes battery / session state. */
export const STATUS_POLL_MS = 10_000;

/** Upload a battery sample batch at most this often while in the app. */
export const SAMPLE_SYNC_MS = 5 * 60_000;

export function isCloudConfigured(): boolean {
  return (
    /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(SUPABASE_URL) &&
    SUPABASE_ANON_KEY.length > 40 &&
    !SUPABASE_ANON_KEY.includes('YOUR-')
  );
}
