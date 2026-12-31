# QuickRecharge / Power Mode — Privacy & data

Last updated: 31 Dec 2026. Applies to **v8.4 (code 16)**.

In plain words: QuickRecharge needs the **battery level** and whether **a
session is running** for safe mode. It only reads **when apps came to the
front** if you choose to turn on optional strict app blocking and grant Android
accessibility. It never stores app names in diagnostics or cloud telemetry and
never reads screen content or keystrokes. There are no app accounts. Every
install gets a **30-day free trial**; payments are deliberately switched off
for now, so after the trial the app locks until payments are opened. The
release build shows a **Google AdMob fullscreen ad** when Power Mode activates
automatically at 30%, and the Google Mobile Ads SDK is the only third-party
advertising or tracking SDK in the app.

## What stays on this phone

All of this lives inside the app's private storage (`SharedPreferences` and
AsyncStorage) unless you send a log or enable cloud sync.

| Data | Details | Limit / retention |
|---|---|---|
| Recent-use timestamps | Package name → last time it came to the foreground, recorded locally only while the optional Android accessibility service is bound (strict app blocking). Used for the 30-minute recent window. Never logged, never uploaded; safe mode never needs accessibility and may store none. | Last 7 days; capped at 300 entries; older entries removed automatically. |
| Session state | Start time, start/end level, target minutes, recent/blocked/trimmed counts, settings snapshot (your original brightness mode, brightness and screen timeout so it can be restored), and your optional strict-mode and prompt-pause preference. | Current/last session only; snapshot cleared on restore. |
| Battery samples | Battery level and charging flag about once a minute during a session. | Capped at 500 samples. |
| Diagnostics | Event names and counts (for example `prompt_allowed`, `settings_restored`, `auto_started`, `activation_ad_triggered`, `ad_load_failed`). | Capped at 200 events. |
| Crash records | Exception class, message and stack trace for the last 5 crashes, kept so you can copy or share them. The crash screen only opens while QuickRecharge itself is in front; a background-service crash does not open over another app, and the next time you open QuickRecharge a recovery dialog offers **Copy** for the full stack. | Capped at 5; cleared by Delete my data. |
| Sync queue | Anonymous auth token, installation id, pending session/sample/diagnostic rows and retry outbox. | Cleared by Delete my data. |
| Trial start & entitlement | The epoch timestamp when this install first launched (starts the 30-day trial). If a device-bound licence token was previously stored, it is kept as proof of purchase. | Kept on Delete my data so deleting data cannot reset the trial or remove a paid licence. Clearing app data or reinstalling removes the trial timestamp because there is no app account. |
| Activation ad flag | A small local flag set when automatic activation at 30% requests the fullscreen ad, cleared as soon as the app handles it. | Deleted on app data clear. |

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

## Fullscreen ads (Google AdMob)

The release app includes the **Google Mobile Ads (GMA Next-Gen) SDK**. When
Power Mode activates **automatically at 30%**, QuickRecharge tries to bring
the app up and shows a fullscreen AdMob interstitial ad first, then continues
into the app. If Android blocks that background open, the ad is requested the
next time you open QuickRecharge. Manual starts never request an ad, and no ad
is requested while the app is locked after the trial ends. Debug and
standalone test builds request Google’s test ad unit; release builds use the
QuickRecharge AdMob unit (`ca-app-pub-5536959332977881/3836887668`).

- The Google Mobile Ads SDK may collect and send to Google: your device’s IP
  address, advertising ID and App Set ID, ad interactions (impressions,
  clicks, dismissals), approximate device/network information and diagnostic
  or performance information. Google uses this to deliver, measure and
  protect ads under its own privacy policy and terms.
- QuickRecharge does **not** send your app list, recent-use timestamps,
  battery readings, sessions or screen content to the ad SDK. The ad request
  is a standard request for the configured ad unit.
- The ads SDK declares the `AD_ID` permission (for the advertising ID) and
  `READ_BASIC_PHONE_STATE`, and uses internet/network state. You can reset or
  delete your advertising ID in Android Settings → Privacy → Ads.
- The ad SDK is initialised only when an activation ad is actually requested,
  not while the 30% watcher is idle. Ads are not requested while QuickRecharge
  is locked.

## Licence, trial and payments (currently switched off)

Every fresh install gets a **30-day free trial** that starts on first launch
and is evaluated on the phone from the stored start timestamp. Payments are
deliberately **not open** in this version: no payment account or final price
is configured, so the paywall shows **“Payments are not open yet”** and no
checkout is started. When the trial ends, QuickRecharge locks Power Mode and
its watcher, and nothing is charged.

The direct-APK licence backend and device-bound token code still exist in the
project for when payments are switched on deliberately, but they are disabled
(`PAYMENTS_OPEN = false`) and this build sends no checkout or licence request:

- In a future build with payments open, tapping **Buy** would send only this
  install's public device key (EC P-256), its SHA-256 fingerprint and the
  product id to the licence backend. The private key is generated in Android
  Keystore and never leaves the phone. No app usage, screen content or
  recent-app data is involved.
- A hosted checkout page would ask for an email address **for the payment
  receipt only**. The backend passes it to the payment provider to start the
  transaction; QuickRecharge's own `license_orders` table would store the
  order id, payment provider reference, product id, public device key,
  fingerprint, status, amount, currency and timestamps — **no email and no
  card data**.
- After the payment provider confirmed payment by signed webhook, the app
  would prove possession of its device key by signing a short-lived server
  challenge and receive a signed entitlement token stored in private app
  storage and verified offline.
- Refunds or chargebacks would mark the order revoked on the licence backend;
  the next Refresh licence / Restore purchase check would clear the local
  token. Uninstalling removes the Android Keystore key, so a fresh download
  cannot reuse an old licence.

## Delete my data

Available in **Privacy & data → Delete my data** and confirmed with a dialog.
It:

1. Stops any running session and the watcher.
2. Restores your original brightness mode, brightness and screen timeout.
3. Wipes recent-use timestamps, session state, settings snapshot, battery
   samples, diagnostics, crash records, auto-start suppression state, the
   activation ad flag and the strict-mode / prompt-pause preference (returning
   blocking to the safe default).
4. Clears AsyncStorage (sync queue, anonymous token, pending rows, guide
   preference).
5. If cloud sync is configured, asks the backend to delete this install's
   device row (cascading its sessions, battery samples and logs); offline it
   tells you a retry is needed.
6. Keeps the trial start timestamp (so deleting data cannot restart the
   30-day trial) and any stored purchase entitlement (proof of payment), and
   leaves the watcher paused until you start Power Mode or tap **Restart
   watcher** in the Keep alive guide.

Android permissions you granted (Accessibility, Modify system settings,
battery exemption, notifications) are OS settings and stay until you turn them
off in Android Settings. Delete my data does not reset your Android
advertising ID; use Android Settings → Privacy → Ads for that.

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
- **Internet and network state:** for the optional Supabase sync and for
  Google AdMob ad loading. The licence backend is dormant while payments are
  switched off.
- **Advertising ID / basic phone state (from the Google Mobile Ads SDK):** used
  by Google AdMob to deliver, measure and protect ads as described above.

## Contact and changes

This document is mirrored in the app under **Privacy & data** and ships with
the project. If the data handling changes, this file and the in-app screen are
updated before release, and the version/date at the top changes.
