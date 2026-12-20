# QuickRecharge / Power Mode — README

**An Android app that makes your battery last longer.** Version **v8.0 (code 12)**,
built and tested on **18–20 Dec 2026** on an **Itel A673L / Android 15**.

> **The honest promise:** the target is **ten hours**, and **no app can guarantee
> ten hours**. QuickRecharge's job is to make the battery last measurably longer and
> steer toward that target. Publish measured results, never a promised number of
> hours.

> **Android only.** iOS does not let one app detect another app's launch or show
> an Allow / Keep prompt over it, so there is no iOS app and no Apple App Store
> listing. See **[`WEBSITE.md`](WEBSITE.md)** for the public website blueprint,
> marketing copy, store-listing copy and Play Store launch checklist.

> **Current checkpoint — 20 Dec 2026.** The v8 code, CI and real-phone checks
> are complete and the test phone is clean. The only open Stage 1 item is the
> live Supabase work, and this machine currently has **no Supabase access at
> all**: no project URL, publishable/anon key, service-role key, personal access
> token, CLI login, MCP tool or logged-in dashboard session, and the GitHub
> repository has no Actions secrets. This was checked across the workspace,
> environment, shell/session history, app configs, browser storage and repo
> settings. Earlier v5/v7 snapshots and migrations 001/002 were done when
> credentials were available in that session; they are not persisted here.
> To unblock everything, create
> `~/.config/quickrecharge/supabase.env` (`chmod 600`) with either
> `SUPABASE_ACCESS_TOKEN=sbp_...` or `SUPABASE_URL`, `SUPABASE_ANON_KEY`,
> `SUPABASE_SERVICE_ROLE_KEY` plus a database connection string. Do not paste
> secrets into chat.

---

## 1. Status at a glance (20 Dec 2026)

| Item | State |
|---|---|
| App | **QuickRecharge** (formerly Optimizer), v8.0 / code 12, React Native + Kotlin, Android 8.0+ (API 24+) |
| Internal id | `com.optimizer` / `OptimizerModule` kept for now as the package/component placeholder; replace before Play submission |
| Latest pushed code | `a7d8de2a86bedd9d8af7167fa99f2bcdb988ca28` (code: charging-excluded session clock + truthful accessibility status; docs follow-up) |
| Latest green CI | Code run **`50569060969`** (commit `a7d8de2`) — TypeScript, **105 static checks**, **42 Kotlin unit tests** (14 policy + 12 auto-start + 5 charging + 6 session clock + 5 prompt gate), debug APK, standalone release APK and standalone test APK |
| Virtual device smoke | Run **`50352885803`** green: AOSP emulators **API 24, 30 and 35** installed, launched, bound the accessibility service and passed the background-crash guard |
| Stability (18–20 Dec 2026) | Background-service crashes no longer open a crash screen over another app; crash record committed synchronously; recovery dialog with **Copy**; `PromptGate` ignores repeated same-package window events; service callbacks guarded; lazy single `ReactHost`. **20 Dec:** app blocker status now follows Android's global accessibility switch (a stale service string can no longer show ON while the blocker is off), and session runtime now counts only on-battery minutes (charging pauses the clock and is never reported as achieved runtime on the Active screen or Summary card). Phone verification in §5 |
| Real phone | Itel A673L / Android 15 (the only device tested end-to-end) |
| Core loop | Verified: 4/4 setup, prompt Allow/Keep/Home/screen-off, 30% exact auto-start, charging wait, missed-crossing catch-up, manual-End suppression/re-arm, clamped power-control truth, End restore, notification End action, watcher health/restart, crash reporter, Delete my data |
| Standalone test build | `optimizer-standalone-test-apk` embeds JS, loads with Metro stopped; test-only licence bypass isolated to `standaloneTest`; release stays locked |
| Ten-hour measurement | **Not complete and no savings shown.** Clean 18.4-min Run A (Power Mode OFF), clean 3.1-min partial Run B and clean 18.4-min full Run B exist (see §3). The full Run B drew **more** current than Run A under unmatched conditions; a controlled ten-hour A/B comparison is still Stage 2 work |
| Cloud/Supabase | Built and unit/static checked, **not verified live and not currently reachable from this machine**. A full access check on 20 Dec found no project URL, anon/service-role key, personal access token, CLI login, MCP tool, browser session or GitHub Actions secret. Migration 003, the 15-check security script, T2/T8 cloud checks and the `v8` source snapshot remain blocked until credentials are placed in `~/.config/quickrecharge/supabase.env` |
| Payments | Paywall + `LicenseProvider` interface built; **no provider connected**; release builds are locked, debug/standaloneTest bypass for testing only. Nothing can be bought or restored yet |
| Launch | **Not ready to publish on Play Store today** as a usable paid app: payment provider, real release keystore/AAB, unique application id, Play Console listing and declarations are still required. Apple App Store is not possible (Android only) |
| Phone after tests | See §8 — restored to original settings and cleaned |

---

## 2. What Power Mode does

Power Mode governs **every launchable app** on the phone. There is **no allow list
and no six-app cap**.

| Feature | Behaviour |
|---|---|
| Recent window | Apps opened or allowed in the last **30 minutes** open without a prompt. Opening one again refreshes its 30-minute window. The recent-use map stays in on-device `SharedPreferences`; package names never enter diagnostics or cloud telemetry. |
| Unused-app prompt | While Power Mode is active, any other launchable app gets a full-screen Accessibility overlay (`TYPE_ACCESSIBILITY_OVERLAY`, no `SYSTEM_ALERT_WINDOW` needed) explaining both choices. **Allow for 30 min** opens the app and records a fresh 30-minute window; **Keep optimised** sends it Home, increments Blocked and does not mark it recent. Home/screen-off/reconnect/teardown dismiss the prompt with no orphaned overlay. A repeated window event for the package already on screen (screen on/unlock, system dialog closing, in-app window change) is ignored by `PromptGate` and does not re-open the prompt. |
| Automatic 30% start | The watcher starts when the app is opened (or after reboot/update via `BOOT_COMPLETED` / `MY_PACKAGE_REPLACED`) using a `specialUse` foreground service. Auto-start fires at **exactly 30%**, never above; waits while charging; a missed crossing (boot/service start/skipped step) starts at the first reading at or below 30%. Manual **End** at or below 30% pauses auto-start until the battery rises above 30%; manual **Start** always works. |
| Auto power control | FULL → BALANCED → CONSERVE → RESERVE based on projected runtime and hard cut-offs at 45%, 20% and 8%. Lowers brightness (never brighter than the user's own setting), shortens screen timeout, trims cached background processes when the projected runtime falls short / in reserve. Restores the user's exact brightness mode, brightness and timeout on End, when charging, and via the notification **End** action. |
| Truthful UI | Active screen shows the values actually applied on the phone (clamped via `PowerPolicy.effectiveBrightness` / `effectiveTimeoutMs` and `PowerController.currentSettings`), the real level name and `TRIMMING` / `NORMAL` for background state. Ending immediately refreshes the 30% notification. |
| Always allowed | Dialer, SMS, keyboard/IME, Settings, launcher, System UI, permission dialogs and system overlays are never blocked or prompted. |
| Licence gate | One-time-purchase paywall and entitlement storage. No provider is connected: release stays locked with “Payments are not connected yet”; debug and standaloneTest show DEV/bypass for testing. No accounts, ads or subscriptions. |
| Session clock | 30-dot matrix, one dot per 20 minutes at the 10-hour target. Counts only **on-battery** minutes while Power Mode is active: charging pauses power control and the clock, and the session summary marks when charging occurred (so charging time is never shown as runtime achieved). The session keeps running after the target is reached. |
| Diagnostics | Local log of event names and counts, readable labels + raw codes, capped at 200 events. Never stores app/package names, screen content, keystrokes or locations. “Send log” shares/queues counts only. |
| Privacy & data screen | Plain-language list of what is stored on the phone and what can leave it, cloud status (`Local only` when unconfigured), crash-report opt-in, and **Delete my data**. |
| Crash reporting | Local ring buffer of the last 5 crashes (class, message, stack) for copy/share; crash upload events (`crash:<class>`) are recorded **only after opt-in** (off by default). Crash records are committed synchronously before the process dies. A crash screen opens **only while QuickRecharge itself is in front**; a background service crash never pulls a full-screen task over another app. Reopening after a crash shows a recovery dialog with **Copy** for the full stack. Full stack traces stay on the phone. |
| Delete my data | Stops session + watcher, restores original display settings, wipes recent-use map, session/snapshot, samples, diagnostics, crashes and auto-start suppression, clears AsyncStorage/sync queue, asks configured cloud to delete the device row, **keeps the purchase entitlement** (proof of payment, not personal data), and leaves the watcher paused until Start or **Restart watcher**. |
| Watcher health / OEM help | Persisted watcher tick + 3-minute stale check, visible on Setup, Diagnostics and Keep alive. Keep alive shows per-brand keep-alive steps (Itel/Tecno/Infinix, Xiaomi/Redmi/POCO, Samsung, Oppo/Realme/OnePlus, Vivo/iQOO, Huawei/Honor, stock Android) with explicit “not yet verified” wording for untested brands, plus **Restart watcher** and battery/app-info shortcuts. |

**Deliberately not touched** (normal apps cannot): refresh rate, Wi-Fi, mobile
data, Bluetooth, system Battery Saver. **Android limits:** background FGS starts
are restricted on Android 12+; OEM battery managers can still kill the watcher.
Cached apps trimmed can restart. No client-side licence check is uncrackable on
a rooted phone.

---

## 3. Measurement: what the battery actually did

The test phone is an **Itel A673L / Android 15** with a 5,000 mAh design battery.
Raw logs are kept in [`measurements/2026-12-18/`](measurements/2026-12-18/).

### Protocol actually used (short runs, not ten hours)

- Phone unplugged, Wi-Fi on, Calculator foreground, screen kept awake by keypad
  taps every 10 s in Run A and the partial Run B.
- Sysfs values read every 10 s: `capacity`, `charge_counter`, `current_now`,
  `voltage_now`, `temp`, `status`.
- **Run A (baseline, Power Mode OFF):** 12:23:11–12:41:32 WAT, **18.35 min /
  108 samples**, brightness 220 manual, screen timeout 15000 ms.
- **Run B partial (Power Mode ON):** 15:16:11–15:19:18 WAT, **3.1 min / 18
  samples**, manual Start at 73% while unplugged; Power Mode clamped brightness
  from 220 to **135**; same timeout, Calculator foreground in 18/18 rows, no
  overlay. Abandoned when the phone was taken for another app (focus left
  Calculator at 15:19:28); earlier 13:02–13:36 attempts were also disturbed
  before reaching ~20 min.
- **Run B full (Power Mode ON):** 21:40:53–21:59:15 WAT, **18.4 min / 111
  samples**, manual Start at 37% while unplugged on the gated `standaloneTest`
  build (code CI run `50380236409`); brightness clamped to **135**, screen
  move timeout 15000 ms, Calculator foreground. The explicitly armed in-app
  drain logger held `SCREEN_BRIGHT_WAKE_LOCK`, wrote sysfs + settings every 10 s
  to `drain_B_sys.csv` and stopped/released the screen after ~18.5 min
  (`drain_B_done`). No overlay was present. The phone was later left with the
  session active, ran flat and was charged again; that later charging exposed
  a misleading wall-clock summary bug (fixed 20 Dec, §4 issue 29). It does not
  alter the raw log.
- Raw logs are in [`measurements/2026-12-18/`](measurements/2026-12-18/):
  `drain_A_sys.csv`, `drain_B_partial_sys.csv`, `drain_B_full_sys.csv`.

### Results so far

| Metric | Run A — Power Mode OFF | Run B partial — Power Mode ON | Run B full — Power Mode ON |
|---|---|---|---|
| Duration / samples | 18.4 min / 108 | 3.1 min / 18 | 18.4 min / 111 |
| Clock (WAT, 18 Dec) | 12:23:11–12:41:32 | 15:16:11–15:19:18 | 21:40:53–21:59:15 |
| Capacity reading | 100% → 99% | 73% → 72% | 37% → 34% |
| `current_now` mean (min…max) | **−391.3 mA** (−842 … −281) | **−468.8 mA** (−924 … −313) | **−461.7 mA** (−1029 … −161) |
| `current_now` projected @5000 mAh | 12.8 h | 10.7 h | 10.8 h |
| `charge_counter` change | 4,990,000 → 4,945,000 µAh = **45 mAh** (147.1 mA endpoint) | 3,630,000 → 3,610,000 µAh = **20 mAh** (385.0 mA endpoint) | 1,840,000 → 1,685,000 µAh = **155 mAh** (506.4 mA endpoint) |
| Projection from charge counter | 34.0 h (unreliable; see limits) | 13.0 h (unreliable; see limits) | 9.87 h (unreliable; see limits) |
| Brightness applied | 220 manual | 135 manual (clamped) | 135 manual (clamped) |
| Voltage / temp raw | 4208→4146 mV / 380→379 | 3849→3871 mV / 415→410 | 3796→3603 mV / 392→396 |

**Honest interpretation:** these are short windows, **not** a ten-hour result,
and **the full clean Run B did not save current**. Over almost the same
duration (18.35 vs 18.37 min), full Run B's mean `current_now` magnitude was
70.4 mA (**18.0%**) higher than Run A, and its `charge_counter` fell 155 mAh
against 45 mAh in Run A (3.4× the rate). The first 10 minutes happened to show
the opposite (instantaneous means −363.9 mA in B vs −379.9 mA in A, 4.2%
lower), which shows how noisy the phone's current reading is; the charge
counter still moved much faster in B. Partial Run B also drew more current
than the same 3.1-minute cut of Run A.

The runs were **not matched conditions**: full Run B started at 37% / 3.80 V
versus Run A at 100% / 4.21 V, it was warmer (39.2→39.6 °C raw vs
38.0→37.9), it ran in the evening rather than noon, and the drain logger held
a wake lock continuously where Run A used keypad taps. Brightness was lower by
design in B (135 vs 220). Those differences can move current in either
direction; they do not prove Power Mode caused the extra draw, but equally
this data gives **no evidence of savings** and supports no runtime-improvement
claim.

**Limits that prevent calling this a ten-hour result:**

1. These are short windows (18.4 min, 3.1 min, 18.4 min), not a full ten-hour
   discharge. Capacity moved only 100→99%, 73→72% and 37→34%.
2. On this phone `current_now` is noisy (roughly −161 to −1029 mA across full
   Run B) and disagrees with the slower `charge_counter` movement (about 2×–3×
   in Run A and roughly opposite sign in half-matched cuts). We report both
   rather than picking whichever gives a nicer number.
3. No matched same-level A/B pair exists; starting level, battery voltage,
   temperature, time of day, Wi-Fi/cellular state, wake-lock method and
   background app activity can all shift current draw. The 3.1-min partial B
   ended early because the phone was used for another app; the full B used the
   gated logger build and continuous wake lock.
4. Screen brightness differs by design (that is the intervention). The screen
   stayed awake in both runs, so the shortened screen timeout was not exercised
   by this test.
5. A full ten-hour A/B comparison at the same starting level with matched
   conditions (and multiple pairs) is still required; thresholds must stay as
   first guesses until then. The ten-hour claim remains **unverified**.
6. The 29h 28m summary shown on 20 Dec after charging was wall-clock time since
   session start and is invalid; the clock fix excludes charging from both the
   Active screen and Summary card. Raw drain logs are unaffected.

---

## 4. Everything built so far, by roadmap stage

`ROADMAP.md` holds the full plan and exit criteria. Summary:

| Stage | Focus | Current status |
|---|---|---|
| 0 | Baseline truth: v8 compiled, release lock, core flows | **Done on Itel A673L / Android 15** |
| 1 | Core loop hardening: 30% auto-start, suppression, boot, prompt lifecycle, UI truth | **Core loop verified on phone; exit still blocked only on live Supabase steps** (migration 003, 15-check security script, T2/T8 cloud checks, `v8` source snapshot) |
| 2 | Measure and tune: 10-hour A/B drain, thresholds from data | **Started — clean 18 Dec Run A (18.4 min), partial Run B (3.1 min) and full Run B (18.4 min) logged; full Run B drew 18% more current under unmatched conditions, so no savings shown; full ten-hour A/B not complete; thresholds unchanged** |
| 3 | Trust and privacy: crash reporting, privacy policy, Delete my data | **Built, CI green, phone-verified on standalone test builds; cloud delete blocked with Stage 1** |
| 4 | OEM resilience: watcher health, per-brand guide, restart path | **Built, CI green, Itel watcher health/restart verified; multi-brand survival unverified/unavailable** |
| 5 | Payments: real provider, restore, reinstall/re-download | **Not started — no provider connected; release stays locked** |
| 6 | Onboarding / UX polish: setup clarity, prompt copy, accessibility labels, notification End action | **Built, CI green, prompt copy + notification End + screens verified on phone** |
| 7 | Beta and launch: real users, store policy, support, measured claims | **Not started — needs Play Console/account, signing, payment provider, beta testers; Apple App Store not possible** |

### Stage 3 — Trust and privacy

- `PrivacyScreen.tsx`: plain-language “Stored on this phone”, “What leaves the
  phone”, crash-report status, Delete my data (with confirmation), and a note
  that purchase entitlement is kept.
- `PRIVACY.md` mirrors the policy, updated to match the code (local crash ring
  of 5, opt-in crash type/count upload, Delete my data, no app names).
- `Diag.kt`: crash ring buffer (`crash_log`, max 5), record-crash helper with a
  synchronous commit before the process dies, and opt-in gating so
  `crash:<class>` diagnostic events are only created when the user switches
  crash reports on. Stack traces never leave the phone.
- `MainApplication.kt` / `CrashActivity.kt` / `MainActivity.kt`: uncaught crash
  capture; the crash screen only opens while a QuickRecharge activity is in front
  (activity lifecycle counter), so a background service crash never opens over
  another app; next open shows a recovery dialog with **Copy** for the full
  stack. `ReactHost` is created lazily as a single instance.
- `BlockerService.kt` / `PromptGate.kt`: accessibility events and service
  connect are guarded; prompt build failure falls back to Home instead of
  crashing; repeated window events for the same package are ignored so screen
  on/unlock or a dialog does not re-open the prompt. 5 JVM tests in
  `PromptGateTest`.
- `PowerService.kt` / `AutoStartController.kt`: service create, tick, command
  and policy-check failures are recorded (`watcher_*_failed`) and absorbed
  instead of crashing the process.
- `OptimizerModule.kt` / bridge / `useOptimizer.ts`: `getCrashes`,
  `clearCrashes`, `setCrashReportsOptIn`, `deleteMyData`.
- `Delete my data`: stops session + watcher, restores display settings, wipes
  native prefs (preserving `license_entitlement`), clears crash ring, clears
  AsyncStorage and sync queue, attempts cloud device-row DELETE when configured,
  and leaves watcher paused (`watcher_paused`). User re-arms via Start or
  **Restart watcher**.

### Stage 4 — OEM resilience

- `PowerService` records a persisted watcher tick; `Store` exposes
  `watcherLastTick` / `isWatcherPaused`.
- `health.ts`: `watcherStale` (3-minute threshold), `watcherAgeLabel`.
- Setup, Diagnostics and `ResilienceScreen.tsx` show watcher running/paused/stale
  state, last tick, and a **Restart watcher** action (`restartWatcher` native
  method).
- `ResilienceScreen.tsx` detects the device brand and shows tailored steps;
  untested brands are labeled “not yet verified”.
- `PowerService.restart` re-delivers `onStartCommand` via `start(context)` only
  (no stop/start cycle that would restore settings mid-session).

### Stage 6 — Onboarding and UX polish

- Prompt overlay explains both choices in full sentences (“Allow lets it open
  for 30 minutes”, “Keep optimised sends it Home to save battery”), includes a
  note that reopening asks again after 30 minutes, and has TalkBack
  `contentDescription`s for both buttons.
- Ongoing notification has an **End** action (`endFromNotification`) that
  applies the same 30%-suppression rule as in-app End, restores settings,
  records `session_ended_notification` and refreshes the notification.
- Setup shows watcher status/paused/stale banner and links to Keep alive,
  Privacy, Diagnostics and Licence; Diagnostics has plain-language event labels
  beside raw codes, plus Privacy / Keep alive / Restart watcher shortcuts.

### Earlier Stage 1 fixes still in the code

- `TRIMMING` / `NORMAL` background label truth (was wrongly `PAUSED`).
- `BatteryReader` / `BatteryCharging`: sticky `ACTION_BATTERY_CHANGED` reads
  charger plug/status so Android 15's false `isCharging()` on weak chargers no
  longer causes auto-start while plugged in (5 JVM tests).
- Clamped live policy values on the Active screen; immediate notification
  refresh on End.
- Prompt lifecycle cleanup on Home, screen-off, accessibility reconnect and
  destroy (no orphan overlay).
- Force-stop recovery: snapshot stays, reopening restarts the service for an
  active session, End restores exactly.
- Debug-only cleartext config for Metro on localhost/10.0.2.2; release keeps
  cleartext disabled.

---

## 5. Verified on the real phone — and what is still not verified

### Verified on Itel A673L / Android 15 (18–20 Dec 2026)

- **CI/build:** final code CI run `50569060969` green: TypeScript, 105 static
  checks, 42 Kotlin unit tests, debug APK, standalone release APK and standalone
  test APK. Earlier runs: `50352887100` (101 checks / 36 tests),
  `50380236409` (gated drain logger) and `50317441914` (stability phone build).
- **Final code phone verification (run `50569060969` standaloneTest APK, 20 Dec
  2026):** Setup showed **3/4 ON** when the blocker was not bound and **4/4 ON**
  once it was bound; with an active unplugged session at simulated 50%, opening
  Calculator recorded `prompt_needed` and `prompt_shown` in Diagnostics. Session
  clock: Active counted **1m** on battery, stayed at **1m** across ~2m15 of
  simulated charging (`dumpsys battery set usb 1; status 2`), resumed to **2m**
  after unplugging (`unplug; status 3`), and End restored brightness **59 / auto
  (1) / 15000 ms / stay_on 0** while Summary reported **2m** with “charging
  paused the clock”. Crash guard: Calculator foreground +
  `adb shell am crash com.optimizer` left Calculator focused with no
  `CrashActivity` or overlay; reopening QuickRecharge showed the recovery dialog
  with **COPY** / **OK**, and OK returned to Setup.
- **Virtual compatibility (CI run `50352885803`):** AOSP emulator smoke passed
  on **API 24 (Android 8.0), API 30 (Android 11) and API 35 (Android 15)**:
  install, launch, accessibility service bind and background-crash guard all
  succeeded. Emulators cover standard API compatibility; OEM battery managers
  still need real-device or cloud-farm testing.
- **Stability hardening (18 Dec 2026):** background-service callback guards,
  crash screen visibility guard + synchronous crash record commit, prompt
  duplicate-event guard (`PromptGate`, 5 JVM tests), lazy single `ReactHost`.
  Code compiled and JVM tests passed in CI; phone verification of this build
  is recorded below.
- **Standalone test build:** embedded JS loads without Metro (Metro is not
  running in this environment); debug/test-only licence bypass works while the
  main manifest/resource keeps release locked.
- **Core loop (earlier v8 + Stage 1):** exact-30 unplugged auto-start with
  `AUTO-STARTED AT 30%` tag; never above 30; charging wait (including weak
  500 mA USB issue fixed); missed-crossing catch-up at 29; manual End at ≤30
  suppression + re-arm above 30; manual Start while suppressed; boot restart on
  build `50201843523`; brightness/timeout apply and exact restore; clamped UI
  values (`23%` / `15 s` case, `TRIMMING`); force-stop recovery; prompt
  Allow/Keep/Home/screen-off/reconnect lifecycle.
- **Latest stability build phone verification (build `50317441914`, Itel
  A673L):** setup reached 4/4 via adb; manual Start showed the active session
  and notification; opening an unused app (Facebook Lite) showed the
  full-screen Allow / Keep prompt; screen off dismissed the prompt and wake did
  **not** re-show it for the same app (`PromptGate`); End restored brightness
  59 / auto / 15000 ms. With Calculator in the foreground,
  `adb shell am crash com.optimizer` left Calculator focused, opened **no**
  `CrashActivity` (0 crash activities), logged a background crash, and
  reopening QuickRecharge showed the "QuickRecharge recovered from a crash" dialog with
  **Copy** and OK. Allow/Keep flows remain as verified on earlier builds.

### Not verified / blocked — treat as unknown until tested

1. **Live Supabase steps:** migration `003_v8_unlimited_apps.sql` has not been
   applied to a real project; the 15-check `supabase/tests/security-checks.mjs`
   has not run live; T2's database/seven-app count and T8's phone-to-cloud
   upload/offline queue/retry have not run end-to-end; the `v8` source snapshot
   has not been uploaded. On 20 Dec the whole machine was checked again and has
   **no usable Supabase credentials**: no `SUPABASE_*` environment variables, no
   `.env`, no `~/.supabase` or CLI login, no MCP/Supabase tool, no project URL or
   keys in the workspace/session history, no logged-in dashboard cookies, and no
   GitHub Actions secrets. `src/config.ts` still holds placeholders. Earlier
   migrations 001/002 and v5/v7 snapshots were done when credentials were
   available in that session, but those credentials are not stored here now.
2. **Full ten-hour A/B drain:** only ~18-minute runs exist (see §3); the full
   clean Run B drew more current than Run A under unmatched conditions, so no
   savings are shown; thresholds are still first guesses.
3. **Boot/update watcher restart on the latest build:** verified earlier on
   build `50201843523`; not re-run on the newest build because the phone has a
   PIN lock (do not reboot without Kevin present). `BootReceiver` code is
   unchanged.
4. **Other brands / OEM battery managers:** Xiaomi, Oppo, Vivo, Samsung, Huawei,
   Tecno/Infinix (beyond this one Itel) are untested; per-brand steps are guides
   only.
5. **Live payments / true reinstall-proof entitlement:** no provider is wired;
   release stays locked; nothing can be bought or restored. No client-only
   licence check is reinstall-proof.
6. **5-user unaided setup test and 20–50 user beta:** not run (no participants
   or distribution).
7. **Play Store release readiness:** no upload keystore/AAB, no Play Console
   listing/declarations, application id placeholder, no payment provider.
   **Apple App Store:** impossible — Android-only by platform design.
8. **Earlier v7.4/historical items:** v7.4 was verified on Itel A100; Supabase
   migrations 001/002 and the 12-check security script were tested earlier
   against a project, but cannot be re-run here without credentials.

---

## 6. Quick start and builds

Need Node.js 18+, JDK 17, Android SDK 35 / build-tools 35.0.0, and an Android
8.0+ phone with USB debugging.

```bash
node setup.js --supabase-url https://YOUR-REF.supabase.co --supabase-key YOUR-PUBLISHABLE-KEY
```

`setup.js` checks Node, writes the Supabase URL and publishable key into
`src/config.ts`, installs JS deps, finds the JDK/SDK, writes
`android/local.properties`, builds and installs the debug APK, enables the
Accessibility service over adb, grants screen control and the battery exemption,
starts Metro, forwards port 8081, and launches the app. Without a Supabase
project everything still works offline and cloud sync stays off. Run
`node setup.js --help` for flags.

Manual path:

```bash
npm install
node setup.js --skip-install --skip-adb
cd android && ./gradlew installDebug
cd .. && npm start
```

### Artifacts from GitHub Actions

Workflow: `.github/workflows/android-build.yml`. Latest green code run
`50569060969` produced:

- **`optimizer-release-apk-standalone`** — embedded JS, debug-signed release
  APK, **locked on the paywall** because no payment provider is connected. Not
  an upload-ready Play artifact.
- **`optimizer-debug-apk`** — loads JS from Metro; licence DEV bypass for
  testing; debug-only cleartext allowed only for localhost/127.0.0.1/10.0.2.2.
- **`optimizer-standalone-test-apk`** — internal drain-test build: embedded JS
  (no Metro) and test-only licence bypass in `src/standaloneTest` resources;
  never distribute; used for the phone tests above.
- **`android-unit-test-report`** — JVM test report.

CI APKs are signed with the debug key, so signatures can change between runs;
uninstall an older build if Android refuses the update.

**Release signing note:** `android/app/build.gradle` currently signs `release`
with the debug keystore so CI can produce an installable APK, and there is no
AAB build step. Replace with a real upload keystore and Android App Bundle
before any Play Store upload.

---

## 7. Privacy, backend and database

Telemetry stores **counts, levels and event names only**. There are no app
names, package names, screen content, keystrokes or locations in client
payloads or the database. The recent-use map exists only in on-device
`SharedPreferences`.

Supabase tables: `profiles`, `devices`, `sessions`, `battery_samples`,
`diagnostic_logs`, private `source_snapshots`, private `source_files`. Row level
security is on all seven. `sessions.allowed_app_count` is constrained to
**0–500** by migration 003; one active session per device; closed sessions
immutable; completed sessions need `end_level`; diagnostic payloads with
package fields rejected; `rls_auto_enable` revoked from the public API.

Apply migrations in order in the Supabase SQL editor:

1. `supabase/migrations/001_schema.sql`
2. `supabase/migrations/002_security_hardening.sql`
3. `supabase/migrations/003_v8_unlimited_apps.sql`

Then enable **Authentication → Providers → Anonymous sign-ins**.

Verify live (needs a real project; not done here):

```bash
SUPABASE_URL=https://YOUR-REF.supabase.co \
SUPABASE_ANON_KEY=YOUR-PUBLISHABLE-KEY \
SUPABASE_SERVICE_ROLE_KEY=YOUR-LOCAL-SERVICE-KEY \
node supabase/tests/security-checks.mjs
```

The script creates two throwaway anonymous users and runs **15 live checks**
(RLS isolation, 0–500 count bound accepting 7 and rejecting 501, session state
rules, private backups, payload smuggling, idempotent retry) and cleans up with
the service role key. Keep the service_role key off the app and out of the
repository; the app ships only the publishable/anon key.

Back up source (needs service-role key):

```bash
SUPABASE_URL=https://YOUR-REF.supabase.co \
SUPABASE_SERVICE_ROLE_KEY=YOUR-LOCAL-SERVICE-KEY \
node tools/backup-source.mjs --label v8
node tools/backup-source.mjs --verify v8
```

**Delete my data and cloud:** the app calls `DELETE /rest/v1/devices?id=eq.<id>`
with the user's token when cloud is configured, cascading sessions/samples/logs.
The anonymous auth UUID entry itself is not removed by the app's publishable key;
that is documented in `PRIVACY.md`. Offline deletion reports that a retry is
needed. Full details: [`PRIVACY.md`](PRIVACY.md).

---

## 8. Phone cleanup after the tests

Final state after 20 Dec 2026 testing — **CLEAN** (verified over adb after
cleanup).

Original baseline restored: brightness **59**, mode **auto** (1), screen timeout
**15000 ms**, `stay_on_while_plugged_in=0`, accessibility **off**
(`accessibility_enabled=0`, `enabled_accessibility_services=null`, no bound or
enabled services). Test package `com.optimizer` uninstalled, no optimizer
notifications remain, `/sdcard/ui.xml` removed, and battery simulation reset
(`dumpsys battery reset`). The real battery state after reset was **94%, USB
powered, status charging (2)**. Run A/B temporarily used brightness 220 manual;
the 20 Dec charging-clock test used simulated charging (USB + status 2) while
the phone stayed on USB, then unplugged for the resume check.

At the last clean check (20 Dec 2026, 10:54 WAT): `com.optimizer` was **not
installed**, accessibility was **off**, brightness **59 / auto / 15000 ms /
stay_on 0**, and the real battery was **98%, USB powered, status charging (2)**.
The phone stays in normal use after that check, so its battery level and the
auto-brightness value can change; those are not leftovers from the app. The
important clean state is: package uninstalled, accessibility off and
`stay_on_while_plugged_in=0`.

---

## 9. Payment model and why the release is locked

Direction: **one-time paid app, no user accounts**, where deleting and
re-downloading must still require payment.

Built:

- `PaywallScreen.tsx` gated by `LicenseManager.isUnlocked`.
- `LicenseProvider` interface + `UnavailableLicenseProvider` (`not_connected`)
  that cannot charge and always returns locked.
- Entitlement storage in private `SharedPreferences`, kept across Delete my data.
- Debug (`BuildConfig.DEBUG`) and standaloneTest bypass for testing only;
  release builds stay locked.

Still required before selling (choose one route):

- **Google Play Billing:** one-time non-consumable in-app product, verify with
  `queryPurchasesAsync` so restoring works from the buyer's Google account;
  requires Play Console product setup, real release signing and Play
  distribution. Test purchase, restore, reinstall and refund/revocation.
- **Direct APK + web checkout:** backend verifies payment and issues a
  device-bound entitlement token; re-download without entitlement stays locked.

Do not claim reinstall-proof licensing is active until one route is wired and
tested on a real device.

---

## 10. Website and store launch

See **[`WEBSITE.md`](WEBSITE.md)** for:

- Spotify-style single-page marketing site structure (hero, features, proof,
  privacy, measurement, availability, FAQ, footer) with ready-to-use honest copy.
- Brand tokens matching the app (`#070907` background, `#C9FF3D` lime,
  `#FF6B2C` orange, dot-matrix motif).
- Google Play listing draft (name, short/full description, Data safety and
  Accessibility declaration notes).
- Pre-launch checklist: why the site must show “Launching soon on Google Play”
  until a real listing exists; no App Store button (iOS impossible); real
  screenshots only; no invented claims or quotes.
- Technical shape: static HTML/CSS/JS with a single `PLAY_STORE_URL`, no
  tracking pixels, no web app/login.

**Uploading to stores today is not possible as a sellable app:**

- **Apple App Store:** there is no iOS app and iOS cannot support this app's
  core cross-app prompt mechanism.
- **Google Play:** needs a Play Console developer account, a real release
  keystore and AAB, a unique final application id (current `com.optimizer` is a
  placeholder), a connected payment provider (otherwise every user is stuck on
  the locked paywall), hosted privacy policy/support contact, store assets and
  the Accessibility declaration; new personal Play accounts also have Google's
  closed-testing requirement to satisfy. See `WEBSITE.md` §5 for the full list.

---

## 11. Tests and checks

```bash
npm run typecheck      # TypeScript, no emit
npm run check          # 105 static consistency checks (selfcheck.mjs)
npm run test-plan      # rebuild optimizer-test-plan.xlsx (Python stdlib only)
npm run preview        # interactive v8 preview at http://localhost:8080

cd android && ./gradlew testDebugUnitTest   # 42 Kotlin JVM tests (JDK 17)
```

### Virtual-device compatibility test

There is a virtual Android smoke test for standard-API compatibility without
owning every phone:

- **Workflow:** `.github/workflows/android-emulator-smoke.yml` (manual
  `workflow_dispatch`) builds the standalone test APK and runs it on AOSP
  emulators for **API 24, 30 and 35** (Android 8.0, 11 and 15).
- **Script:** `tools/emulator-smoke.sh` installs the APK, enables the
  accessibility service through adb, launches QuickRecharge, checks the blocker
  service binds and the process is alive, triggers a background crash while
  Settings is in front and fails if `CrashActivity` opens, then reopens the app.
- **What it proves:** install, launch, API-level compatibility, accessibility
  binding and the background-crash guard on standard Android images.
- **What it cannot prove:** OEM battery managers (Xiaomi/MIUI, Samsung One UI,
  Oppo/ColorOS, Vivo/Funtouch, Huawei/HarmonyOS) can still freeze background
  services or block boot starts. Those need real-device cloud testing
  (Firebase Test Lab, BrowserStack or LambdaTest) or physical phones. The app
  keeps the per-brand Keep alive guide, battery-exemption prompt, foreground
  `specialUse` service, boot receiver and Restart watcher for those cases.

Kotlin tests: 14 `PowerPolicyTest` (levels, clamps, effective brightness/timeout)
+ 12 `AutoStartPolicyTest` (30% threshold, charging wait, suppression/re-arm,
recent window) + 5 `BatteryChargingTest` (sticky charger/status semantics) + 6
`SessionClockTest` (unplugged time accrues, charging intervals skipped,
transitions, clock rollback) + 5 `PromptGateTest` (new foreground accepted,
same-package repeat ignored, blank/whitespace ignored) = 42.

`optimizer-test-plan.xlsx` has six sheets (Read me, Setup, Test plan with nine
on-phone tests, Drain log, Troubleshooting, Cloud + security with 15 live
checks). Test results on the Itel A673L:

| Test | Result | Evidence / why blocked |
|---|---|---|
| T1 Recent window and unused prompt | **Pass** | Allow opens + records recent; reopening within 30 min opens freely; Keep sends Home and increments Blocked; Home/screen-off/reconnect dismiss; prompt copy + accessibility labels verified on build `50286786755`. `PromptGate` same-package dedup added 18 Dec with 5 JVM tests in CI `50317441914`; phone-verified on build `50317441914` (screen off dismissed the prompt; wake did not re-show it for the same app) |
| T2 No six-app cap | **Blocked** | No picker/cap in code/checks; live Supabase 0–500 bound (7 accepted, 501 rejected) and cloud count need migration 003 + real config |
| T3 Calls, messages and essentials | **Pass** | Settings/Home/system prompts stay usable; essentials list unchanged |
| T4 Auto-start at 30% | **Pass** | Full matrix incl. boot on build `50201843523`; exact-30, tag, charging wait re-verified on `50272935406`; watcher callbacks guarded in final build `50317441914` |
| T5 Manual End below 30% | **Pass** | Suppression, no restart, re-arm above 30, manual Start while suppressed verified |
| T6 Screen control and policy | **Pass** | Clamped live values, restore, force-stop recovery verified; notification End action verified on build `50286786755` |
| T7 Licence gate | **Pass** | Debug shows DEV/bypass; release locked paywall verified on run `50170570704`; paywall code unchanged since; latest release built by CI |
| T8 Diagnostics, cloud and privacy | **Blocked** (device-side privacy passed) | Counts-only log and on-device screens/Delete my data/crash opt-in verified on build `50286786755`; background crash guard phone-verified on build `50317441914` (Calculator stayed foreground, no CrashActivity; reopening showed the recovery dialog with Copy and OK); cloud upload/offline queue/retry/delete blocked on missing live credential/migration 003 |
| T9 Ten-hour drain comparison | **Blocked** | Clean 18 Dec short runs exist (Run A 18.4 min, partial Run B 3.1 min, full Run B 18.4 min); full Run B drew 18% more current under unmatched conditions, so no savings shown; full ten-hour A/B not complete (§3) |

---

## 12. Project layout

```
src/                      React Native app
  screens/                Setup, Paywall, Active, Diagnostics, Summary, SetupGuide,
                          PrivacyScreen, ResilienceScreen
  components/             Dot matrix, capsule chart, battery dial, panels, buttons
  native/Optimizer.ts     JS ↔ Kotlin bridge (26 native methods)
  sync/                   Supabase anonymous auth, offline queue, idempotent uploads
  useOptimizer.ts         Shared state/actions for every screen
  health.ts               Event labels and watcher staleness helpers
  config.ts               Supabase placeholders, 30% / 30m / 600m constants
android/                  Kotlin + Gradle project (com.optimizer)
  .../OptimizerModule.kt  Native module: status, sessions, licence, diagnostics,
                          crashes, deleteMyData, restartWatcher, settings intents
  .../Store.kt            SharedPreferences state (recent-use map, session, snapshot,
                          samples, watcher tick/paused, crash opt-in, entitlement)
  .../Diag.kt             Event log (200 cap) + local crash ring (5 cap) + opt-in
  .../blocker/            Accessibility service, unused-app prompt, PromptGate, app catalog
  .../power/              PowerPolicy, AutoStartPolicy, SessionClock, BatteryCharging,
                          BatteryReader, PowerController, PowerService, AutoStartController,
                          BootReceiver
  .../license/            LicenseProvider interface + LicenseManager gate
supabase/
  migrations/             001_schema.sql, 002_security_hardening.sql,
                          003_v8_unlimited_apps.sql
  tests/security-checks.mjs   15 live cloud/security checks
test-plan/                xlsx builder (Python stdlib)
preview/                  Offline interactive v8 UI preview
tools/                    selfcheck.mjs (105 checks), backup-source.mjs, emulator-smoke.sh
.github/workflows/        android-build.yml, android-emulator-smoke.yml
measurements/2026-12-18/  Raw drain logs and analysis scripts from this session
screenshots/              Real app screenshots captured on Itel A673L
WEBSITE.md                Marketing website blueprint, copy deck, store listing
PRIVACY.md                Privacy policy mirrored in-app
ROADMAP.md                Staged plan and exit criteria
setup.js                  One-command project + phone setup
```

---

## 13. Next actions (in order)

1. **Supabase live exit — currently blocked on access, not code:** create
   `~/.config/quickrecharge/supabase.env` (`chmod 600`) containing either a
   Supabase personal access token (`SUPABASE_ACCESS_TOKEN=sbp_...`) or the
   project `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` and a
   database connection string (`SUPABASE_DB_URL`). With that file present, apply
   migration 003, run the 15-check `security-checks.mjs`, configure
   `src/config.ts`, build/install the cloud-enabled test APK, complete T2 (seven
   recent apps, database count 0–500) and T8 (upload, offline queue, retry, no
   duplicates, Delete my data cloud row), upload/verify the `v8` source
   snapshot, then close Stage 1. Never paste the service-role key or access
   token into chat.
2. **Complete the ten-hour A/B drain comparison** with full runs from the same
   starting level, matched voltage/temperature/apps/screen-on method and
   multiple pairs; the only clean ~18-min full Run B drew more current than Run
   A, so tune thresholds only from matched data; publish only measured results.
3. **Stage 5 payments:** pick Google Play Billing or direct-APK backend checkout,
   implement `LicenseProvider`, test purchase/restore/reinstall/refund, then
   remove the permanently locked release state.
4. **Play Store preparation:** final app name + icon, unique application id,
   release keystore + AAB workflow, privacy policy URL, store listing assets,
   Accessibility declaration/demo video, Data safety and content rating; check
   closed-testing requirements. Build the website from `WEBSITE.md` with
   `PLAY_STORE_URL` empty until the listing is live.
5. **More phones and beta:** test at least two more brands, then 20–50 beta
   users; watch second-session rate, 7-day retention, measured drain gain and
   crash-free sessions.
6. **No Apple App Store:** Android only; never promise an iOS release.
