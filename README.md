# Optimizer / Power Mode

An Android app that keeps a phone alive for longer. Pick up to **six apps**, turn on Power Mode, and every other app sends you back to the home screen. Calls, messages, the keyboard, Settings and the home screen keep working. On top of that, auto power control dims the screen, shortens the timeout and pauses background apps when the battery will not last.

The target is ten hours. **No app can guarantee ten hours.** The real promise is: make the battery last measurably longer, and steer towards the target. Publish measured results, never a promised number of hours.

Version: **v7.4**. Android only. It reads no screen content and stores no app names in telemetry.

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
   - **`optimizer-release-apk-standalone`** — install this on your phone. The JS bundle is embedded, so it opens with no Metro/server. Best for real testing.
   - **`optimizer-debug-apk`** — debug build that loads JS from Metro (`npm start` + `adb reverse tcp:8081 tcp:8081`). Use this when you are actively developing.
3. Copy the APK to the phone (USB/Drive/WhatsApp), tap to install, and allow “Install unknown apps”.
4. Grant the four permissions on the phone (the workflow cannot do adb for you): Accessibility → Optimizer ON (Android 13+: App info → ⋮ → *Allow restricted settings* first), then Allow “Modify system settings”, then Battery → Unrestricted, then Notifications.

> The release APK is signed with the debug key so it is installable for testing. Before any Play Store upload, replace it with a real release keystore and a proper Accessibility justification.

Then on the phone: open **Optimizer**, turn on the four accesses (App blocker is required), pick apps, and press **Start Power Mode**.

> The blocker is an Android Accessibility service. Android 13+ may require **App info → ⋮ → Allow restricted settings** before the accessibility toggle can be switched on. This cannot be done from inside the app.

---

## What it does, honestly

| Feature | Behaviour |
|---|---|
| Six-app blocker | Any launchable app outside the list is sent home. The always-allowed set covers the dialer, SMS, keyboard, Settings, the launcher and system UI. |
| Auto power control | FULL → BALANCED → CONSERVE → RESERVE. It projects the drain against the time left, with hard cut-offs at 45%, 20% and 8%. Brightness never exceeds your own setting, the timeout never gets longer, and your original values return when the session ends or the charger is plugged in. |
| Background trimming | Below 20%, cached background processes are trimmed. They can restart; this is an Android limit, not a bug. |
| Session clock | 30 dots, one per 20 minutes at a 10-hour target. The session keeps running after the target is reached. |
| Battery samples | One reading per minute, stored on the phone and uploaded in batches. |
| Diagnostics | Event names and counts, capped at 200 entries. "Send log" uploads counts only. |
| Session summary | Duration, start and end level, allowed and blocked counts, plus a share card. |

Deliberately not touched, because normal apps cannot: refresh rate, Wi-Fi, mobile data, Bluetooth and the system Battery Saver.

---

## Privacy and backend

Telemetry stores **counts, levels and event names only**. There are no app names, package names, screen content, keystrokes or locations anywhere in the client payloads or the database. The Diagnostics screen repeats this to the user.

Supabase tables:

- `profiles`, `devices`, `sessions`, `battery_samples`, `diagnostic_logs`
- private `source_snapshots`, `source_files` (source backup; no user policies, grants revoked)

Security is enforced where the data lives, not only in the app:

- Row level security on all seven tables; users only see their own rows.
- `allowed_app_count` is constrained to 1–6.
- One active session per device, by unique index.
- Closed sessions are immutable; a completed session must have an end level.
- A diagnostic payload containing `package`/`packageName` is rejected by a trigger.
- `rls_auto_enable` is revoked from the public API.

The app ships only the project URL and the **publishable / anon** key. The `service_role` key is for local scripts and must never enter the app bundle.

### Apply the database

In the Supabase SQL editor, run in this order:

1. `supabase/migrations/001_schema.sql`
2. `supabase/migrations/002_security_hardening.sql`

Then enable **Authentication → Providers → Anonymous sign-ins**. This is the one dashboard step that cannot be done by the setup script.

### Verify it

```bash
SUPABASE_URL=https://YOUR-REF.supabase.co \
SUPABASE_ANON_KEY=YOUR-PUBLISHABLE-KEY \
SUPABASE_SERVICE_ROLE_KEY=YOUR-LOCAL-SERVICE-KEY \
node supabase/tests/security-checks.mjs
```

The script creates two throw-away anonymous users, runs 14 live checks (RLS isolation, the six-app cap, session state rules, private backups, payload smuggling and idempotent retries), and removes the users when the service key is present. Run it on a development project.

### Back up the source

```bash
SUPABASE_URL=https://YOUR-REF.supabase.co \
SUPABASE_SERVICE_ROLE_KEY=YOUR-LOCAL-SERVICE-KEY \
node tools/backup-source.mjs --label v7

# compare local files against the stored SHA-256 fingerprints
node tools/backup-source.mjs --verify v7
```

Text source files only, capped at 512 KiB each. The service-role key stays on your machine.

---

## Tests and checks

```bash
npm run typecheck     # TypeScript, no emit
npm run check         # static consistency checks (JS ↔ Kotlin, SQL, preview, docs)
npm run test-plan     # rebuild optimizer-test-plan.xlsx (Python stdlib only)
npm run preview       # http://localhost:8080 — interactive UI preview
```

Kotlin unit tests (needs JDK 17):

```bash
cd android && ./gradlew testDebugUnitTest
```

**The only real proof is on a phone.** Work through `optimizer-test-plan.xlsx`: setup, eight functional tests, the five-hour drain log (Power Mode on vs off on the same phone), troubleshooting and the cloud/security checklist. Record Pass, Fail or Blocked for every row.

---

## Project layout

```
src/                      React Native app
  screens/                Setup, Picker, Active, Diagnostics, Summary
  components/             Dot matrix, capsule chart, battery dial, panels
  native/Optimizer.ts     JS ↔ Kotlin contract
  sync/                   Supabase auth, offline queue, idempotent uploads
  useOptimizer.ts         State and actions used by every screen
android/                  Kotlin + Gradle project (com.optimizer)
  .../blocker/            Accessibility service and app catalog
  .../power/              PowerPolicy (pure, tested) and PowerController
  .../OptimizerModule.kt  Native module exposing status, sessions, logs
supabase/
  migrations/             Schema, RLS, constraints, triggers, hardening
  tests/                  Live security and retry checks
test-plan/                .xlsx builder (no pip, no openpyxl)
preview/                  Self-contained interactive phone preview
tools/                    selfcheck and source-backup scripts
setup.js                  One-command setup
```

---

## What is verified — and what is not

Verified here:

- `npm install`, `tsc --noEmit`, and the static consistency checks.
- The workbook is generated and parses as an xlsx.
- The database migrations and the 14 security checks were built and exercised against the Supabase project.
- The source backup tables and SHA-256 fingerprint comparison.

Not verified, and must be treated as unknown until it runs:

1. The app has never been compiled or run on a phone. Expect a few compile fixes.
2. The Kotlin unit tests have not been executed (no JDK in the build environment).
3. Brightness values and level cut-offs are first guesses; real drain data is needed.
4. Phone-to-Supabase upload has not run end to end.
5. Behaviour on phones with aggressive battery managers (Xiaomi, Oppo, Vivo, Samsung, Huawei) is unknown.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| Red screen: "unable to load script" | Start Metro (`npm start`) and check the phone and laptop are on the same network, or run `adb reverse tcp:8081 tcp:8081`. |
| "Native module missing" | A JS-only install. Rebuild: `node setup.js`, or `cd android && ./gradlew installDebug`. |
| Accessibility toggle greyed out | App info → ⋮ → Allow restricted settings, then enable Accessibility. |
| Apps still open | Re-enable the blocker; Diagnostics should show `blocker_connected`. On Xiaomi/Oppo/Vivo allow Autostart and lock the app in recents. |
| Session dies with the screen off | Allow the battery exemption, then set the app to Unrestricted in the OEM battery manager. |
| Cloud stays OFF | Check `src/config.ts`, anonymous sign-ins, and that you used the publishable key. |
| Sync 409 | A killed app left an active session. The client closes it as `abandoned` and retries; confirm only one active row remains. |
| Duplicate rows | Should not happen: ids are client UUIDs and uploads use ignore-duplicates. Investigate any code path that regenerates ids. |

---

## Next actions

1. Run `node setup.js` with the phone connected.
2. Work through the eight on-phone tests. Note Pass/Fail and send the Diagnostics log when something breaks.
3. Do one full five-hour run with Power Mode and one without, on the same phone under similar use. That difference is the product.
4. Tune the thresholds from real drain data, then start a small beta before building more.
