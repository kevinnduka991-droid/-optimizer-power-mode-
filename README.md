# Optimizer / Power Mode

An Android app that keeps a phone alive for longer. **v8 has no allow list and no six-app cap.** Power Mode governs every launchable app on the phone:

- Apps opened or allowed in the last **30 minutes** open freely.
- Any other app shows an on-screen **Allow for 30 min / Keep optimised** prompt first. Keep optimised sends it back Home.
- Power Mode starts itself when the battery reaches **30%** (never above; while charging it waits; a manual End at or below 30% pauses auto-start until the phone charges above 30%).
- Calls, messages, the keyboard, Settings, the launcher and system dialogs always stay usable.
- On top of that, auto power control dims the screen, shortens the timeout and trims unused background apps when the battery will not last.

The target is ten hours. **No app can guarantee ten hours.** The real promise is: make the battery last measurably longer, and steer towards the target. Publish measured results, never a promised number of hours.

Version: **v8.0** (code 12). Android only. It reads no screen content and stores no app names in telemetry.

The staged improvement plan lives in **[`ROADMAP.md`](ROADMAP.md)**. Each stage is finished only after CI is green and the behaviour has been proven on a real phone.

---

## Quick start

You need:

- Node.js 18 or newer
- JDK 17
- Android Studio with **SDK 35** and **build-tools 35.0.0**
- An Android 8.0+ phone with USB debugging on

Unzip the project, open a terminal in this folder, and run:

```bash
node setup.js --supabase-url https://YOUR-REF.supabase.co --supabase-key YOUR-PUBLISHABLE-KEY
```

`setup.js` checks Node, writes the Supabase URL and publishable key into `src/config.ts`, installs the JavaScript libraries, finds the JDK and Android SDK, writes `android/local.properties`, builds and installs the debug APK, enables the Accessibility service over adb, grants screen control and the battery exemption, starts Metro, forwards it over USB with `adb reverse`, and launches the app.

Without a Supabase project the app works fully offline; cloud sync simply stays off. Run `node setup.js --help` for every flag.

**Licence note:** the one-time-purchase gate is built, but **no payment provider is connected yet**. Debug builds bypass the gate (`BuildConfig.DEBUG`) so the blocker, prompt and 30% auto-start can be tested on a phone. Release builds stay locked on the paywall with an honest "Payments are not connected yet" message until a provider is wired.

### If you prefer the manual path

```bash
npm install
node setup.js --skip-install --skip-adb
cd android && ./gradlew installDebug
cd .. && npm start
```

### No Android Studio? Download the APK from GitHub Actions

This repo includes `.github/workflows/android-build.yml`. It runs the TypeScript checks and the Kotlin unit tests, then builds two APKs on GitHub's servers (no local JDK/SDK needed).

1. Push this project to GitHub (`main`/`master`), or open the **Actions** tab and run **Android build** manually (workflow_dispatch).
2. Open the finished run → **Artifacts** and download:
   - **`optimizer-release-apk-standalone`** — standalone APK (JS bundle embedded, no Metro needed). In v8 this build is **locked by the paywall** until payments are connected; use it to verify the locked state.
   - **`optimizer-debug-apk`** — debug build that loads JS from Metro (`npm start` + `adb reverse tcp:8081 tcp:8081`). The licence gate is bypassed here, so this is the build for phone-testing v8 behaviour. A debug-only network config allows cleartext HTTP to `localhost`/`10.0.2.2` for Metro; release builds keep cleartext disabled.
3. Copy the APK to the phone (USB/Drive/WhatsApp), tap to install, and allow “Install unknown apps”.
4. Grant the four permissions on the phone (the workflow cannot do adb for you): Accessibility → Optimizer ON (Android 13+: App info → ⋮ → *Allow restricted settings* first), then Allow “Modify system settings”, then Battery → Unrestricted, then Notifications.

> CI APKs are signed with the debug key and the signature can change between runs. Uninstall an older build before installing a newer one if Android refuses the update.

Then on the phone: open **Optimizer**, turn on the four accesses (App blocker is required), return to the dashboard once so the 30% watcher starts, then either press **Start Power Mode** or let the battery reach 30% and let it start itself.

> The blocker is an Android Accessibility service. Android 13+ may require **App info → ⋮ → Allow restricted settings** before the accessibility toggle can be switched on. This cannot be done from inside the app.

---

## What it does, honestly

| Feature | Behaviour |
|---|---|
| Recent-use window | Apps opened or allowed in the last 30 minutes open without a prompt. Opening one again refreshes its 30-minute window. The map of recent package names stays on the device, never in diagnostics or cloud sync. |
| Unused-app prompt | While Power Mode is active, any other launchable app gets a full-screen Accessibility overlay (`TYPE_ACCESSIBILITY_OVERLAY`, no `SYSTEM_ALERT_WINDOW` needed). **Allow for 30 min** opens it and records its window; **Keep optimised** sends it Home and increments Blocked. |
| No app cap | There is no picker and no six-app limit. All launchable apps are governed by the same rule. Telemetry's existing `allowed_app_count` column now carries the *count* of recent apps (0–500), never names. |
| Automatic 30% start | The opt-in foreground watcher (started once the app has been opened, then restarted after reboot/update via `BOOT_COMPLETED`) starts Power Mode at exactly 30% while unplugged. It never starts above 30%. If the 30% crossing was missed (boot/service start/skipped step), it starts at the first reading at or below 30%. It waits while charging. Ending manually at or below 30% pauses auto-start until the battery rises above 30%. Manual Start is always available. |
| Auto power control | FULL → BALANCED → CONSERVE → RESERVE. It projects the drain against the time left, with hard cut-offs at 45%, 20% and 8%. Brightness never exceeds your own setting, the timeout never gets longer, and your original values return when the session ends or the charger is plugged in. |
| Background trimming | When the projected runtime falls short of the target (and in reserve mode), cached background processes are trimmed. Recent apps and always-allowed essentials are kept. They can restart; this is an Android limit, not a bug. |
| Licence gate | One-time-purchase paywall and entitlement storage exist. No provider is connected, so release builds stay locked and debug builds show DEV. No accounts are required. Wiring a provider later is deliberately isolated in `LicenseManager`/`LicenseProvider`. |
| Session clock | 30 dots, one per 20 minutes at a 10-hour target. The session keeps running after the target is reached. |
| Battery samples | One reading per minute, stored on the phone and uploaded in batches. |
| Diagnostics | Event names and counts, capped at 200 entries. "Send log" uploads counts only. |
| Session summary | Duration, start and end level, recent and blocked counts, plus a share card. Auto-started sessions are tagged. |

**Latched-in essentials:** the dialer, SMS, keyboard/IME, Settings, the launcher, System UI, permission dialogs and packages the app cannot identify as launchable are never blocked or prompted.

**Honest auto-start limits:** starting a foreground service from the background is restricted by Android 12+. The watcher is started when the app is foregrounded and from `BOOT_COMPLETED`/`MY_PACKAGE_REPLACED` using the `specialUse` foreground service type. Aggressive OEM battery managers can still kill it; allow the battery exemption and OEM autostart.

Deliberately not touched, because normal apps cannot: refresh rate, Wi-Fi, mobile data, Bluetooth and the system Battery Saver.

---

## Payment model (built, not yet connected)

The product direction is a **one-time paid app with no user accounts**, where deleting and re-downloading must still require payment.

What exists in v8:

- A paywall screen (`PaywallScreen.tsx`) gated by `LicenseManager.isUnlocked`.
- A `LicenseProvider` interface with an `UnavailableLicenseProvider` (`id = "not_connected"`) that cannot charge and always returns locked.
- Entitlement token storage in private `SharedPreferences`, written only after a provider reports a verified unlock.
- Debug builds bypass the gate via `BuildConfig.DEBUG`; release builds do not.

What is still required before selling:

- **Google Play route:** Google Play Billing one-time non-consumable product, verified via `queryPurchasesAsync` (restores from the buyer's Google account without an app login; needs Play Console product setup and Play distribution).
- **Direct-APK route:** a web checkout plus a backend that verifies payment and issues a device-bound entitlement token; re-downloading without that entitlement stays locked.
- No client-side check is uncrackable on a rooted phone, and nothing in this build claims reinstall-resistant licensing is active yet. Do not publish the release as purchasable until a provider is connected and tested.

---

## Privacy and backend

Telemetry stores **counts, levels and event names only**. There are no app names, package names, screen content, keystrokes or locations anywhere in the client payloads or the database. The recent-use map exists only in on-device `SharedPreferences`. The Diagnostics screen repeats the privacy rule to the user.

Supabase tables:

- `profiles`, `devices`, `sessions`, `battery_samples`, `diagnostic_logs`
- private `source_snapshots`, `source_files` (source backup; no user policies, grants revoked)

Security is enforced where the data lives, not only in the app:

- Row level security on all seven tables; users only see their own rows.
- `sessions.allowed_app_count` is constrained to **0–500** by migration 003 (v7 was 1–6). It carries the recent-app count, never a list.
- One active session per device, by unique index.
- Closed sessions are immutable; a completed session must have an end level.
- A diagnostic payload containing `package`/`packageName` is rejected by a trigger.
- `rls_auto_enable` is revoked from the public API.

The app ships only the project URL and the **publishable / anon** key. The `service_role` key is for local scripts and must never enter the app bundle.

### Apply the database

In the Supabase SQL editor, run in this order:

1. `supabase/migrations/001_schema.sql`
2. `supabase/migrations/002_security_hardening.sql`
3. `supabase/migrations/003_v8_unlimited_apps.sql`

Migration 003 drops the old `sessions_allowed_app_count_check` (1–6) and replaces it with 0–500. Then enable **Authentication → Providers → Anonymous sign-ins**. This is the one dashboard step that cannot be done by the setup script.

### Verify it

```bash
SUPABASE_URL=https://YOUR-REF.supabase.co \
SUPABASE_ANON_KEY=YOUR-PUBLISHABLE-KEY \
SUPABASE_SERVICE_ROLE_KEY=YOUR-LOCAL-SERVICE-KEY \
node supabase/tests/security-checks.mjs
```

The script creates two throw-away anonymous users, runs 15 live checks (RLS isolation, the v8 count bound — 7 accepted and 501 rejected, session state rules, private backups, payload smuggling and idempotent retries), and removes the users when the service key is present. Run it on a development project.

### Back up the source

```bash
SUPABASE_URL=https://YOUR-REF.supabase.co \
SUPABASE_SERVICE_ROLE_KEY=YOUR-LOCAL-SERVICE-KEY \
node tools/backup-source.mjs --label v8

# compare local files against the stored SHA-256 fingerprints
node tools/backup-source.mjs --verify v8
```

Text source files only, capped at 512 KiB each. The service-role key stays on your machine.

---

## Tests and checks

```bash
npm run typecheck     # TypeScript, no emit
npm run check         # static consistency checks (JS ↔ Kotlin, SQL, preview, docs)
npm run test-plan     # rebuild optimizer-test-plan.xlsx (Python stdlib only)
npm run preview       # http://localhost:8080 — interactive v8 UI preview
```

Kotlin unit tests (needs JDK 17):

```bash
cd android && ./gradlew testDebugUnitTest
```

The unit tests cover `PowerPolicy` (12 tests) and `AutoStartPolicy`/`UsagePolicy` (12 tests: 30% threshold, charging wait, suppression until >30%, recent-window boundary).

**The only real proof is on a phone.** Work through `optimizer-test-plan.xlsx`: setup, nine functional tests (recent window/prompt, no cap, essentials, 30% auto-start, manual-End suppression, screen control/policy, licence gate, diagnostics/cloud privacy, ten-hour drain comparison), troubleshooting and the cloud/security checklist. Record Pass, Fail or Blocked for every row.

The interactive preview (`preview/index.html`) mirrors the v8 flow offline: setup/auto-start, licence paywall, active session with unused-app prompt, diagnostics and summary. It is simulated and makes no network requests.

---

## Project layout

```
src/                      React Native app
  screens/                Setup, Paywall, Active, Diagnostics, Summary, Guided setup
  components/             Dot matrix, capsule chart, battery dial, panels
  native/Optimizer.ts     JS ↔ Kotlin contract
  sync/                   Supabase auth, offline queue, idempotent uploads
  useOptimizer.ts         State and actions used by every screen
android/                  Kotlin + Gradle project (com.optimizer)
  .../blocker/            Accessibility service, recent-use prompt, app catalog
  .../power/              PowerPolicy, AutoStartPolicy, PowerService, AutoStartController
  .../license/            LicenseProvider interface and LicenseManager gate
  .../OptimizerModule.kt  Native module exposing status, sessions, licence, logs
supabase/
  migrations/             001 schema, 002 hardening, 003 v8 count bound
  tests/                  Live security and retry checks (15)
test-plan/                .xlsx builder (no pip, no openpyxl)
preview/                  Self-contained interactive phone preview
tools/                    selfcheck (77 checks) and source-backup scripts
setup.js                  One-command setup
```

---

## What is verified — and what is not

Verified on v7.4 earlier (Itel A100 / Android 15):

- CI compiled both APKs and ran the Kotlin unit tests.
- Guided permission setup, blocker allow/block debounce, brightness/timeout apply and restore were exercised on the phone.
- Supabase migrations 001/002, RLS and the live security/retry script were exercised against the project.

Verified on v8.0 (CI run `50170570704` + Itel A673L / Android 15, 18 Dec 2026):

- CI green: TypeScript, static self-check, 24 Kotlin unit tests (12 `PowerPolicyTest` + 12 `AutoStartPolicyTest`), debug and standalone release APKs built.
- Release APK stays honestly locked on the paywall ("Payments are not connected yet", provider `not_connected`); debug build shows licence `DEV`.
- Debug APK loads JS from Metro over localhost after the debug-only network config; guided setup reaches 4/4.
- Recent-use window and prompt overlay work: unused Calculator shows the Allow / Keep prompt; Allow opens it, records the timestamp and reopening it later opens freely; unused Clock shows the prompt; Keep optimised sends it Home, increments Blocked and does not record it as recent; Home dismisses the prompt with no orphan overlay; Settings stays always available without a prompt.
- Manual Start at 38% while charging works and pauses power control while plugged in. Simulated unplug enters CONSERVE (brightness 135, timeout 30 s), and End restores the saved brightness/timeout and marks the session inactive.
- Bug found and fixed in Stage 1: the Active screen labelled active background trimming as `PAUSED`; it now says `TRIMMING`.

Not verified for v8 yet — treat as unknown until tested:

1. Auto-start at exactly 30%, never above 30%, waiting while charging, missed-crossing start at a lower reading.
2. Manual End at or below 30% suppressing auto-start, and re-arming once charged above 30%.
3. Watcher restart after reboot (`BootReceiver`) and an auto-started session appearing in the app, notification and summary.
4. The Stage 1 `TRIMMING` fix after the next CI build and phone install.
5. Phone-to-Supabase upload end to end (repo config holds placeholders, so cloud sync is off until setup writes real values); migration 003 and the 15-check live script are not applied yet.
6. The promised ten-hour comparison: no measured A/B drain run exists yet, and thresholds are still first guesses.
7. Auto-start survival on aggressive OEM battery managers (Xiaomi, Oppo, Vivo, Samsung, Huawei, Tecno/Infinix).
8. Live payments are not connected; release builds are intentionally locked and reinstall-proof licensing is not active.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| Red screen: "unable to load script" | Start Metro (`npm start`) and check the phone and laptop are on the same network, or run `adb reverse tcp:8081 tcp:8081`. |
| "Native module missing" | A JS-only install. Rebuild: `node setup.js`, or `cd android && ./gradlew installDebug`. |
| Accessibility toggle greyed out | App info → ⋮ → Allow restricted settings, then enable Accessibility. |
| Unused app opens without prompt | Confirm the blocker and session are active, and that the app hasn't been opened in the last 30 minutes (recent apps open freely by design). Essentials such as the dialer, SMS, keyboard, Settings, launcher and system dialogs never prompt. |
| 30% auto-start never fires | Debug build or unlocked client, blocker ON, notification present, battery exemption granted. Ending below 30% pauses auto-start until charged above 30%. Check Diagnostics for `watcher_start_blocked`/`boot_received`; on OEMs allow autostart/Unrestricted. |
| Session dies with the screen off | Allow the battery exemption, then set the app to Unrestricted in the OEM battery manager. |
| Release build stuck on paywall | Expected: no payment provider is connected, so release builds stay locked. Test features with the debug APK; wire a real `LicenseProvider` before selling. |
| Cloud stays OFF | Cloud sync requires `src/config.ts` to hold a real Supabase URL and publishable key (the repo placeholders keep cloud off), anonymous sign-ins ON, and the right key. |
| Sync 409 | A killed app left an active session. The client closes it as `abandoned` and retries; confirm only one active row remains. |
| Duplicate rows | Should not happen: ids are client UUIDs and uploads use ignore-duplicates. Investigate any code path that regenerates ids. |

---

## Next actions

Follow `ROADMAP.md`. Stage 1 (current) finishes the core phone proof:

1. Push the Stage 1 fixes (roadmap, `TRIMMING` label, docs), wait for CI, reinstall the debug APK with Metro.
2. Test 30% auto-start (never above 30, charging waits, exact 30, missed lower reading), manual-End suppression/re-arm, and reboot/watcher restart on the phone.
3. Confirm the auto-started session appears correctly in the app, notification and summary, and that settings restore after End/reboot/force-stop.
4. Then move to Stage 2: the measured ten-hour A/B drain test and threshold tuning.
