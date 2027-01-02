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

export const SUPABASE_URL = 'https://anslpcqpsiuzpgyghfxc.supabase.co';
export const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFuc2xwY3Fwc2l1enBneWdoZnhjIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1NDcyMzksImV4cCI6MjExMjEyMzIzOX0.Cl-IwjtHuJ67Lm4avv3NHd_DIMs5U7HsJ-f2p89twIk';

/** Where businesses find out how to buy a sponsor ad. */
export const ADVERTISE_URL = 'https://quickreecharge.com/#advertise';

/** The honest promise: steer towards ten hours. */
export const TARGET_MINUTES = 600;

/** Auto Power Mode starts when the battery reaches this level. */
export const AUTO_START_LEVEL = 30;

/** Apps opened or allowed within this window may open without a prompt. */
export const RECENT_WINDOW_MINUTES = 30;

/** Temporary pause for strict-mode unused-app prompts. */
export const BLOCKER_PAUSE_MINUTES = 30;

/** Upper bound for counts-only telemetry after the six-app cap was removed. */
export const MAX_TELEMETRY_APP_COUNT = 500;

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
