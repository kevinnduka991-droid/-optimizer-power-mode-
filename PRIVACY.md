# QuickRecharge / Power Mode — Privacy & data

Last updated: 30 Dec 2026. Applies to **v8.2 (code 14)**.

In plain words: QuickRecharge needs the **battery level** and whether **a
session is running** for safe mode. It only reads **when apps came to the
front** if you choose to turn on optional strict app blocking and grant Android
accessibility. It never stores app names in diagnostics or cloud telemetry,
never reads screen content or keystrokes, has no accounts, no ads and no
third-party analytics or tracking SDKs.

## What stays on this phone

All of this lives inside the app's private storage (`SharedPreferences` and
AsyncStorage) unless you send a log or enable cloud sync.

| Data | Details | Limit / retention |
|---|---|---|
| Recent-use timestamps | Package name → last time it came to the foreground, recorded locally only while the optional Android accessibility service is bound (strict app blocking). Used for the 30-minute recent window. Never logged, never uploaded; safe mode never needs accessibility and may store none. | Last 7 days; capped at 300 entries; older entries removed automatically. |
| Session state | Start time, start/end level, target minutes, recent/blocked/trimmed counts, settings snapshot (your original brightness mode, brightness and screen timeout so it can be restored), and your optional strict-mode and prompt-pause preference. | Current/last session only; snapshot cleared on restore. |
| Battery samples | Battery level and charging flag about once a minute during a session. | Capped at 500 samples. |
| Diagnostics | Event names and counts (for example `prompt_allowed`, `settings_restored`, `auto_started`). | Capped at 200 events. |
| Crash records | Exception class, message and stack trace for the last 5 crashes, kept so you can copy or share them. The crash screen only opens while QuickRecharge itself is in front; a background-service crash does not open over another app, and the next time you open QuickRecharge a recovery dialog offers **Copy** for the full stack. | Capped at 5; cleared by Delete my data. |
| Sync queue | Anonymous auth token, installation id, pending session/sample/diagnostic rows and retry outbox. | Cleared by Delete my data. |
| Purchase entitlement | Proof that this install was unlocked. For direct-APK checkout this is a backend-signed token bound to this install's Android Keystore public key. | Kept on Delete my data: it is proof of payment, not personal data, so deleting data does not remove a licence you paid for. |

**Not stored:** screen content, keystrokes, clipboard, contacts, location,
photos, call logs, SMS content, or the list of apps you open.

## What is uploaded (cloud sync)

Cloud sync is **off** in builds whose `src/config.ts` still holds placeholders —
the Diagnostics screen shows “Local only” and nothing is uploaded. When a
Supabase project is configured:

- The app signs in **anonymously** (a random auth id, no name, email or
  profile) and registers a device row with brand, model, Android version and
  API level.
- While you use it, it uploads session timings and battery levels, the
  count of recently used apps at session start (0–500, never names; zero when
  strict app blocking is off and recent-use tracking is not active), battery
  samples, and diagnostic event names/counts.
- **Crash reports are off by default.** When you switch them on, only the
  crash type (exception class name) and count are recorded as diagnostic
  events and can be uploaded. Stack traces and messages never leave the phone.
- Uploads are queued offline and retried idempotently with client-generated
  ids; duplicates are ignored.

Cloud rows are kept until you tap **Delete my data** or the project owner
removes them. The anonymous sign-in entry contains no personal details; the
app's delete call removes the device row and cascades to its sessions, battery
samples and diagnostic logs. The anonymous auth entry itself (a random UUID)
is not removed by the app's publishable key.

## Licence checkout (configured direct-APK release builds)

Release builds built with the hosted licence backend URL and signing public
key use the one-time purchase without an app account. The live backend runs
**Paystack in test mode** with a placeholder `₦500` price pending Kevin's final
price/promo decision; builds without those build settings stay locked and
charge nothing. In a configured build:

- Tapping **Buy** sends this install's public device key (EC P-256), its
  SHA-256 fingerprint and the product id to the licence backend. The private
  key is generated in Android Keystore and never leaves the phone. No app
  usage, screen content or recent-app data is sent.
- The hosted checkout page asks for an email address **for the payment
  receipt only**. The backend passes it to the payment provider (Paystack) to
  start the transaction; QuickRecharge's own `license_orders` table stores the
  order id, payment provider reference, product id, public device key,
  fingerprint, status, amount, currency and timestamps — **no email and no
  card data**.
- After the payment provider confirms payment by signed webhook, the app
  proves possession of its device key by signing a short-lived server
  challenge and receives a signed entitlement token. The token is stored in
  the app's private storage as the purchase entitlement and verified offline.
- Refunds or chargebacks mark the order revoked on the licence backend
  (Paystack `refund.processed` webhook or the backend admin revoke endpoint);
  the next **Refresh licence** / **Restore purchase** check clears the local
  token. Offline tokens do not expire by themselves.
- Licence orders stay on the licence backend as proof of purchase and refund
  accounting. They are not removed by **Delete my data** and contain no app
  usage or email data. Uninstalling removes the Android Keystore key, so a
  fresh download cannot reuse the old licence.

## Delete my data

Available in **Privacy & data → Delete my data** and confirmed with a dialog.
It:

1. Stops any running session and the watcher.
2. Restores your original brightness mode, brightness and screen timeout.
3. Wipes recent-use timestamps, session state, settings snapshot, battery
   samples, diagnostics, crash records, auto-start suppression state and the
   strict-mode / prompt-pause preference (returning blocking to the safe
   default).
4. Clears AsyncStorage (sync queue, anonymous token, pending rows, guide
   preference).
5. If cloud sync is configured, asks the backend to delete this install's
   device row (cascading its sessions, battery samples and logs); offline it
   tells you a retry is needed.
6. Keeps the purchase entitlement and leaves the watcher paused until you
   start Power Mode or tap **Restart watcher** in the Keep alive guide.

Android permissions you granted (Accessibility, Modify system settings,
battery exemption, notifications) are OS settings and stay until you turn them
off in Android Settings.

## Permissions and why

- **Accessibility service (optional strict app blocking):** Safe mode is the
  default and never requires or uses it to intercept launches. Only if you
  explicitly turn on strict mode and enable the service in Android Settings,
  it uses `canRetrieveWindowContent="false"` to read only the package name of
  the window that came forward and the screen-off broadcast, records the
  timestamp on-device, and shows the Allow / Keep optimised overlay while Power
  Mode is active and prompts are not paused (30-minute pause, resumable
  anytime). It logs counts, never package names.
- **Modify system settings:** used only to lower brightness / shorten timeout
  (never above your own values) and to restore them.
- **Battery optimisation exemption / foreground notification:** keeps the
  30% watcher and session clock alive in safe mode or strict mode. The ongoing
  notification shows battery level, time/counts and never app names.
- **System Battery Saver:** QuickRecharge only reads whether Android Battery
  Saver is on and opens the system settings screen for you. It never toggles
  Battery Saver itself.
- **Internet:** only for the optional Supabase sync and, when configured, the
  licence checkout/verification described above.

## Contact and changes

This document is mirrored in the app under **Privacy & data** and ships with
the project. If the data handling changes, this file and the in-app screen are
updated before release, and the version/date at the top changes.
