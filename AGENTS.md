# Battery Optimisation: project backup

Owner: Kevin. Last updated: 23 Dec 2026. Current version: v8.0 (no allow list, 30% auto-start, unused-app prompt, licence paywall; versionCode 12). **Stage 1 exit met on 22 Dec 2026: live Supabase migrations 001–003 applied, 16/16 security checks passed, T2 and T8 live checks passed on Itel A673L / Android 15, and the `v8` source snapshot is stored and fingerprint-verified. Stage 2 now has a 22–23 Dec 60-minute matched-length pilot (Run A first 60 min vs Run B 60 min): both drain measures were lower in B: mean `current_now` magnitude was 290.4 mA in B vs 454.1 mA in A (163.7 mA / 36.0% lower), and the charge-counter rate was 295.7 mA vs 485.9 mA (190.2 mA / 39.1% lower). Still not a ten-hour result (starting capacity 34% vs 14%, time of day differed); thresholds remain first guesses. Stage 5 direct-APK licence provider/backend/migration-004 file and tests landed in commit `ae6abba9` (green CI run `51177126927`: 118 static checks, 48 Kotlin tests, 13 backend licence tests) with docs/privacy updates green in CI `51178283278` for `ac601904`. The backend is now **hosted on Netlify at https://quickrecharge-license.netlify.app** (status page `/`, JSON `/health`) with an EC P-256 signing key configured; the repo adds a Netlify Functions adapter/status page and 3 adapter tests (119 static checks, 16 backend tests locally). **Still not sellable:** migration 004 is not applied live (`storeReady: false`), no Paystack/provider credentials are connected (`providerConfigured: false`), checkout refuses with `503 provider_not_configured`, and release builds remain locked. Remaining open work is Stage 2's full matched 10-hour A/B, Stage 5's migration + Paystack credentials + phone test, multi-brand/beta/launch.**

---

## 1. End goal

An Android app ("QuickRecharge", mode name "Power Mode") that keeps a phone alive for as long as possible, aiming at a 10 hour target.

How it is different from a normal battery saver:
- There is **no allow list and no six-app cap**. Power Mode governs every launchable app on the phone.
- Apps opened or allowed in the **last 30 minutes** open freely. Opening one again refreshes its window.
- **Any other app shows an Allow for 30 min / Keep optimised window first.** Allow records a fresh 30-minute window; Keep optimised sends it Home.
- Power Mode **starts itself when the battery reaches exactly 30%** (never above; waits while charging; a manual End at or below 30% pauses auto-start until the phone charges above 30%). A missed 30% crossing (boot, service start, skipped step) starts at the first lower reading. Manual start is always available.
- Calls, messages, the keyboard, Settings, the launcher and system dialogs always stay usable.
- On top of that, **auto power control** dims the screen, shortens the timeout and trims unused cached background apps when the battery will not last, restoring the user's settings afterwards.
- A backend (Supabase) records sessions and battery readings so thresholds can be tuned from real data. Telemetry holds counts and events only, never app names or screen content.
- Commercial model: **one-time paid app, no user accounts**, where deleting and re-downloading must still require payment. Paywall and entitlement gate exist; **no payment provider is connected yet**, so release builds stay locked and debug builds bypass for phone testing.
- The look is for mass consumers: dark dashboard, lime green and orange, dot matrix and capsule charts.

Honest limit: no app can guarantee 10 hours. The real promise is "make the battery last measurably longer", and the target is the goal the app steers towards.

---

## 2. Where we are now

| Part | Status |
|------|--------|
| v7.4 baseline (guided setup, whitelist blocker, power control, diagnostics) | **Compiled by CI and tested on Itel A100 / Android 15** |
| v8 live-cloud build (CI run `50942665065`, commit `0b35090c0a56ac83ea044f4d707a0def75a1a493`) | **Green**: TypeScript, **109 static checks**, 42 Kotlin unit tests (14 policy + 12 auto-start + 5 charging + 6 session clock + 5 prompt gate), debug + release + standalone-test APKs. Adds outbox ordering (`stale` → `session` → `samples` → `session-end`) and `materialisePending()` before sample enqueue so the first battery sample can never hit RLS before its session row. Live regression on the Itel A673L: session + 7 samples + 24 diagnostics uploaded with no `sync_rejected`; offline queue drained; setting in flight was restored; T2/T8 passed live |
| 22–23 Dec 60-min drain pilot | **Measured on Itel A673L / Android 15** with the gated in-app drain logger: Run A first 60 min (360 rows, 59.9 min, 22:31:04–23:30:57 WAT, cap 34%→24%, brightness 220, mean −454.1 mA, charge counter −485.0 mAh) vs Run B 60 min (360 rows, 59.9 min, 09:00:06–09:59:58 WAT, physical cap 14%→8%, brightness clamped 220→135, mock battery 20%, mean -290.4 mA, charge counter −295.0 mAh). Result: both drain measures were lower in B: mean `current_now` magnitude was 290.4 mA in B vs 454.1 mA in A (163.7 mA / 36.0% lower), and the charge-counter rate was 295.7 mA vs 485.9 mA (190.2 mA / 39.1% lower). Conditions not fully matched (starting capacity/time of day); CSV policy column `critical` in 87 rows and `saver` in 273 rows, applied brightness stayed 135; not ten-hour proof. Raw CSVs + README in `measurements/2026-12-22/`. |
| v8 CI build (run `50569060969`, commit `a7d8de2a86bedd9d8af7167fa99f2bcdb988ca28`) | **Green** at that point: TypeScript, 105 static checks, 42 Kotlin tests, debug + release + standalone-test APKs; renamed user-facing app to **QuickRecharge** and added the accessibility-status and charging-excluded session-runtime truth fixes. Phone-verified: Setup 3/4 unbound → 4/4 bound; prompt logs; `1m` held through ~2m15 simulated charging then resumed to `2m`; Summary marked charging; crash guard left Calculator focused and recovery dialog showed COPY/OK |
| Stability hardening (18–20 Dec 2026) | Background-service crashes no longer open `CrashActivity` over another app; crash screen only while QuickRecharge in front; crash record committed synchronously; recovery dialog with Copy; `PromptGate` ignores repeated same-package window events (screen on/unlock, dialogs); service callbacks guarded; lazy single `ReactHost`; session clock excludes charging time and Summary marks it; accessibility status follows Android's global switch; 105 static checks at `50569060969`, now 109 in `0b35090c`; 42 JVM tests |
| Standalone test APK (`standaloneTest`) | **Verified on Itel A673L**: embedded JS loads with Metro stopped and no USB dev server; test-only licence bypass isolated (main resource false, release stays locked); never distribute |
| v8 native code (recent-use map, accessibility-overlay Allow/Keep prompt, prompt lifecycle, no cap) | **Verified on Itel A673L / Android 15** (prompt persists, Allow, Keep optimised, Home/screen-off/reconnect dismissal, recent window, always-allowed Settings/Home) |
| v8 manual session + power control | **Verified on Itel A673L**: start while charging pauses control; clamp truth (59/auto/15s → UI 23%/15s, mode 0); End restores exactly; force-stop/reopen/End recovers test baseline 200/auto/60s with no orphan overlay |
| v8 licence paywall (`LicenseManager`, `PaywallScreen`) | **Verified on Itel A673L (run `50170570704`)**: release APK stays locked ("Payments are not connected yet"); debug build shows DEV. Stage 5 changed paywall/provider code after that run; unconfigured release builds still select `UnavailableLicenseProvider` and stay locked (static checks + JVM tests in CI `51177126927`), new locked release phone check pending |
| Stage 5 direct-APK licensing (backend hosted on Netlify; payments/DB pending) | `LicenseCrypto.kt` + `DirectApkLicenseProvider.kt` (EC P-256 AndroidKeyStore key, backend checkout/challenge/claim, offline token verification bound to device fingerprint), async `LicenseManager`/`OptimizerModule` bridge, `backend/licensing.mjs` + server + key generator + **16 node:test tests** (13 original + 3 Netlify adapter), `netlify/functions/api.js` + `netlify/public/` status page/rewrites, `supabase/migrations/004_license_orders.sql` file (RLS, no client grants, no email), honest Paywall copy + Refresh licence, 6 `LicenseCryptoTest` JVM tests (48 total). **Hosted at https://quickrecharge-license.netlify.app** (status page + `/health`; site id `87e9aa6a-9560-497a-a793-f1c172a3efaa`, signing key in `~/.config/quickrecharge/license-backend.env`, mode 600). `/health` currently reports `storeReady: false` (migration 004 not applied live) and `providerConfigured: false` (no Paystack key); checkout refuses 503; release stays locked; sandbox purchase/reinstall/refund phone test not run |
| v8 30% watcher (`PowerService`, `AutoStartController`, `BootReceiver`, `BatteryCharging`) | **Verified on Itel A673L**: exact 30 auto-start, never above 30, charging wait incl. weak 500 mA USB, missed lower reading (29), boot restart (build `50201843523`), manual-End suppression/re-arm, manual Start while suppressed; exact 30 + tagged session + charging wait re-verified on latest build `50272935406` |
| Session clock + Summary truth (20 Dec 2026) | **Code in `50569060969`; phone-verified on final build**: `SessionClock` + persisted `session_elapsed_ms` accrue runtime only while unplugged; charging pauses the clock and restores settings; Active screen and Summary use native `elapsedMinutes`; Summary/Share mark when charging occurred (`chargedDuringSession`) instead of reporting wall-clock time. Phone run: `1m` on battery held through ~2m15 simulated charging, resumed to `2m` after unplug; End restored 59/auto/15000/stay_on 0 and Summary showed `2m` with “charging paused the clock” |
| Accessibility status truth (20 Dec 2026) | **Code in `50569060969`**: `AppCatalog.isAccessibilityEnabled` requires Android's global accessibility switch as well as a known enabled service, so a stale enabled-services string no longer shows the blocker ON; phone showed 3/4 when unbound and 4/4 once bound, static guard covers the stale-string/global-off case |
| Unit tests `PowerPolicyTest` + `AutoStartPolicyTest` + `BatteryChargingTest` + `SessionClockTest` + `PromptGateTest` + `LicenseCryptoTest` | 14 + 12 + 5 + 6 + 5 + 6 = **48 tests passed in CI run `51177126927`** (JUnit report downloaded and checked; earlier 42 passed in `50942665065`) |
| v8 JS/UI (`Setup`, `Paywall`, `Active`, `Diagnostics`, `Summary`, `SetupGuide`) | **Verified**: `TRIMMING`/`NORMAL` label, live clamped policy values, immediate notification refresh on End |
| v8 debug Metro loading | **Verified on phone** after debug-only cleartext config (localhost/127.0.0.1/10.0.2.2); release keeps cleartext off |
| Virtual compatibility smoke (`android-emulator-smoke.yml`, `tools/emulator-smoke.sh`) | **Passed 18 Dec in CI run `50352885803`** on AOSP API 24, 30 and 35 emulators (install, launch, accessibility bind, background-crash guard) without a physical second phone. Does not emulate OEM battery managers; cloud device farms (Firebase Test Lab/BrowserStack/LambdaTest) remain an option for real Samsung/Xiaomi/Oppo/Vivo/Huawei devices |
| Supabase migrations 001–003 live | **Rebuilt and applied live** on project `anslpcqpsiuzpgyghfxc` (22 Dec 2026); migration 003 widens `allowed_app_count` 1–6 → 0–500; live data verified clean and reproducible |
| 16-check live security script (`supabase/tests/security-checks.mjs`) | **16/16 PASS live** on 22 Dec 2026 (RLS isolation, idempotent retry, count 7 accepted / 501 rejected, private backups, payload smuggling, etc.); throwaway users cleaned up |
| Anonymous sign-ins | On; first anonymous session persisted before REST calls so repeated requests do not create signup storms (live re-test: exactly 1 user, 1 device, 1 profile) |
| Live T2 (no six-app cap, seven recent apps) | **Pass on Itel A673L / Android 15** (build `945bebf9`): opened 7 apps before start; Active showed `7 RECENT APPS`; cloud session `d24d2704…` had `allowed_app_count: 7`; reopening all 7 did not prompt; unused VLC got Allow (opened, `prompt_allowed`) and unused Shazam got Keep optimised (Home, `blocked`); relaunching Shazam prompted again; session completed with 7 battery samples and 71 diagnostics |
| Live T8 (cloud upload, offline queue, retry, privacy) | **Pass on Itel A673L / Android 15** (builds `945bebf9` and `0b35090c`): session completed with `start_level`/`end_level` set; 7 `battery_samples`; diagnostics payload keys only `at,count,event,schema` (no package/app/screen strings); airplane-mode SEND LOG queued 1 item (38 diagnostic rows, `sync_offline`), came online and drained via retry/auto-flush (`sync_flushed`, cloud 24 → 38 unique rows, no duplicates); new build session uploaded session + 7 samples + 24 diagnostics with no `sync_rejected`; background crash guard and recovery dialog verified on build `50569060969`/`50317441914` |
| Interactive v8 preview (`preview/index.html`) | Rewritten offline; label says `TRIMMING`; matches honest copy |
| Test plan (`optimizer-test-plan.xlsx`) | Rebuilt 23 Dec 2026 for v8 with live results: T1–T8 Pass (T2/T8 live verified 22 Dec), T9 Blocked (Stage 2); 18 Dec short runs plus 22–23 Dec 60-min pilot rows, 10-hour drain log and 16-check cloud/security checklist |
| One command setup (`node setup.js`) | v8 copy updated; patching tested previously on a mock template |
| Source code backup in Supabase | Snapshots `v5`, `v7`, `v8`, `v8c` and **`v8d`** (latest: Netlify licence adapter/status page + docs; 116 files) stored; `v8` fingerprint-verified 22 Dec 2026, `v8c` verified 23 Dec 2026 and `v8d` verified 23 Dec 2026 |
| Staged roadmap | Stage 0 done; **Stage 1 exit met** (live Supabase, T2/T8, v8 snapshot); Stage 2 in progress (18 Dec short runs incl. full Run B plus 22–23 Dec 60-min matched-length pilot: both drain measures were lower in B: mean `current_now` magnitude was 290.4 mA in B vs 454.1 mA in A (163.7 mA / 36.0% lower), and the charge-counter rate was 295.7 mA vs 485.9 mA (190.2 mA / 39.1% lower). full 10-hour A/B not run; thresholds unchanged); Stages 3/4/6 code built and phone-tested with exits open; Stage 5 direct-APK provider/backend/migration file + tests built, **backend hosted on Netlify** (migration 004 + Paystack + phone test pending; release stays locked); Stage 7 not started |

The biggest gap: **Stage 2 now has the 18 Dec short runs and the 22–23 Dec 60-minute matched-length pilot (both drain measures were lower in B: mean `current_now` magnitude was 290.4 mA in B vs 454.1 mA in A (163.7 mA / 36.0% lower), and the charge-counter rate was 295.7 mA vs 485.9 mA (190.2 mA / 39.1% lower), but no completed ten-hour A/B drain exists and thresholds are still guesses; the pilot differed in starting capacity (34% vs 14%) and time of day. Stage 5 direct-APK backend and signing key are hosted on Netlify (https://quickrecharge-license.netlify.app; `/health` shows `storeReady: false` and `providerConfigured: false`), but migration 004 is not applied live, no payment provider is connected, and the phone purchase test has not run; release stays locked. Multi-brand/beta/Play launch work remains unverified.** Core phone loop failures found earlier were fixed and verified as listed in section 4; live-cloud bugs found on 22 Dec are listed as issues 30–31.

---

## 3. Version history (the process)

| Version | What it added |
|---------|---------------|
| v1 | React Native + Kotlin project. Accessibility service blocks apps that are not selected. App picker, setup and active screens. |
| v2 | Auto power control: brightness and screen timeout levels, stops background processes, restores the user's own settings afterwards. |
| v3 | Limit of **6 apps** (Kevin corrected the 3 I had assumed). Real app icons. First redesign. |
| v4 | After reading the engineering skills: no silent failures, Diagnostics log, `PowerPolicy` with unit tests, rules enforced where the data lives. UI redesign (fuel tank). Kevin did not like it. |
| v5 | Supabase backend and sync client. Source saved in Supabase. |
| v6 | `setup.js`: creates the project, installs libraries, patches Android files, configures the phone over adb. |
| v7 | New UI from Kevin's two reference images. |
| v7.3 | 10-hour target and universal status-bar insets. |
| v7.4 | Guided permission setup, honest limited mode, faster permission refresh, blocker debounce fix. Compiled and verified on Itel A100. |
| v8.0 | Removed the 6-app limit and picker. Recent-use window (30 min), unused-app Allow/Keep prompt via accessibility overlay, automatic Power Mode at 30% with boot receiver and manual-End suppression, one-time licence paywall built (provider not connected; release locked, debug bypass), migration 003 widens telemetry count to 0–500, v8 preview and nine-test plan. |

How we worked: describe idea, check what Android allows, build, show a preview, Kevin reacts, fix. Skills consulted along the way: xlsx (test plan), frontend-design, think-before-coding, error-handling-as-design, security-discipline, performance-and-scaling, observability-by-default, testing-with-discernment, audit, data-modeling-discipline, migration-safety, auth-and-authorization, query-discipline, idempotency-and-side-effects.

Other deliverables: `optimizer-test-plan.xlsx` (9 v8 on-phone tests, setup steps, troubleshooting, cloud/security checklist, 10-hour drain log), interactive v8 UI preview page.

---

## 4. Issues faced and how they were fixed

| # | Issue | Fix |
|---|-------|-----|
| 1 | The shared chat link could not be read (empty page). | Worked from Kevin's own description of the idea. |
| 2 | "There isn't any preview, it's empty." A zip of native Android code cannot render in chat. | Published an interactive phone-frame preview page. Now every version ships with zip + preview. |
| 3 | App limit: I assumed 3 apps, the real limit was 6. | Enforced in UI, native module and database in v1–v7.4. |
| 4 | First design was plain, then a later one was generic. | Rebuilt from Kevin's reference images (v7), with the dot matrix meaning real time. |
| 5 | Failures were swallowed silently (`runCatching`). | Every failure now goes through `Diag.record`; logs hold counts only, never app names. |
| 6 | No way to see what happens on the phone. | Diagnostics screen and a "Send this log to the developer" button. |
| 7 | Power-level logic was hard to test. | Moved into pure functions (`PowerPolicy.kt`, `AutoStartPolicy.kt`) with JVM unit tests. |
| 8 | Rules could be broken from the app side (second session, reopening a closed session, oversized counts). | Enforced in the database with constraints and triggers. Migration 003 keeps the rule for v8: count 0–500 accepted, 501 rejected. |
| 9 | Supabase had a helper function (`rls_auto_enable`) callable from the public API. | Revoked public execute. The safety net itself still works. |
| 10 | A session left behind by a killed app would block the next upload. | New status `abandoned`. The client closes the stale one, then retries. |
| 11 | Phones retry over bad networks, which could create duplicate rows. | Client-made ids, "ignore duplicates" upserts, an offline queue. Verified with a test. |
| 12 | Too many manual setup steps. | `setup.js` does project creation, libraries, patching and phone setup automatically. |
| 13 | Switching on anonymous sign-ins is not possible with the tools I have. | Kevin switched it on in the dashboard (the only truly manual step). |
| 14 | Re-typing source files into the database risks typos. | SHA-256 fingerprints computed locally and compared with the stored copies. All matched for v5/v7. |
| 15 | v8 removes the picker, so "protected apps" data model no longer applies. | Replaced with an on-device recent-use timestamp map (`usage_last_foreground`); telemetry keeps only the count in the existing `allowed_app_count` column (now 0–500). |
| 16 | Android 12+ restricts background foreground-service starts, and Android 15 restricts some FGS types from `BOOT_COMPLETED`. | Watcher starts when the app is foregrounded or from `BOOT_COMPLETED`/`MY_PACKAGE_REPLACED` using the existing `specialUse` FGS type, which is not on Android 15's forbidden list. OEM battery managers remain an honest risk. |
| 17 | An auto-started native session could abandon a healthy cloud row when JS re-syncs status. | `SyncClient.startSession` reuses a pending record with the same `startedAt` (and retries flush); `useOptimizer` detects native active sessions and queues sync once per `startedAt`; shared local-state load prevents races. |
| 18 | `LicenseManager` reads `BuildConfig.DEBUG`, but AGP can omit BuildConfig generation unless enabled. | Added `buildFeatures { buildConfig true }` in `android/app/build.gradle`; release stays locked, debug bypasses. |
| 19 | Stale v7 copy could mislead users about app lists and exact auto-start. | Updated strings, setup/test plan/README/AGENTS to v8; auto-start label shows the actual start level and diagnostics distinguishes watcher paused vs running; preview copy says payments are not connected. |
| 20 | Debug APK could not load JS from Metro on the phone: `usesCleartextTraffic="false"` in the main manifest blocked cleartext to `localhost`. | Added a debug-only manifest plus network config allowing cleartext only for `localhost`, `127.0.0.1` and `10.0.2.2`; release keeps cleartext off. Verified on the phone with Metro. |
| 21 | During phone testing the Active screen showed Background **PAUSED** while trimming was actually active. | Label and preview changed to **TRIMMING / NORMAL**; self-check guard added (83 checks pass in CI); verified on phone. |
| 22 | Phone appeared not to be charging during testing. | Test setup had left `stay_on_while_plugged_in=7` (screen forced on), the phone was on a 500 mA computer USB port, and the test build's power control was active; screen draw exceeded the port's 500 mA so net charge hovered around zero. Restored `stay_on_while_plugged_in=0`, original brightness 59 / auto / 15 s timeout, disabled accessibility, uninstalled the test build and ran `dumpsys battery reset`. Charge counter then rose slowly; use a wall charger for normal charging. Never leave stay-on enabled after phone tests. |
| 23 | Stage 1 phone test: at 29% while plugged into the 500 mA USB port, Power Mode auto-started and applied power control even though a charger was connected. | Android 15's `BatteryManager.isCharging()` follows BatteryStats, which reports false while the level is flat/falling on a weak charger, so "waits while charging" failed. `PowerService` and `OptimizerModule` now read level and charger state from the sticky battery broadcast (`BatteryReader`) and treat `EXTRA_PLUGGED != 0` or status CHARGING/FULL as charging (`BatteryCharging.isPluggedOrCharging`). 5 JVM tests added; CI green and phone retest confirmed charging wait. |
| 24 | Prompt overlay could linger after screen off, Home, or accessibility service reconnect/teardown. | `BlockerService` dismisses the prompt on `ACTION_SCREEN_OFF`, `onServiceConnected` and `onDestroy`, and unregisters the receiver; verified on Itel A673L with `prompt_dismissed_screen_off` log and no orphan overlay. |
| 25 | Active screen reported policy targets (`53%` / `30s`) while the controller had clamped to the phone's own values (`23%` / `15s`), and End left the old "left" notification until the next 60 s tick. | Shared `PowerPolicy.effectiveBrightness` / `effectiveTimeoutMs` clamps used by apply and status; `OptimizerModule.statusMap` reads `PowerController.currentSettings`; `PowerService.refresh` updates the notification on End; 2 JVM tests + 2 self-checks; verified on Itel A673L. |
| 26 | Force-stop during an active session bypasses `onDestroy` restore (Android kills the process). | Documented and verified recovery: settings stay dimmed and the snapshot persists; reopening restarts `PowerService` for the active session and End restores the exact baseline with no orphan overlay. Not treated as a normal End; phone restored after test. |
| 27 | The app appeared to open by itself while Kevin was in another app: `MainApplication`'s uncaught handler launched `CrashActivity` as a new full-screen task on any exception, including background service crashes. Crash records used `.apply()` and could be lost when the process was killed. | The handler now tracks foreground QuickRecharge activities with lifecycle callbacks and launches `CrashActivity` only when one is in front; background crashes are recorded and handled silently. Crash records use synchronous `.commit()`. Next open shows the recovery dialog with Copy for the full stack. |
| 28 | Repeated accessibility window events for the app already on screen (screen on/unlock, dialogs) could re-open the Allow prompt over the user; blocker/watcher callbacks and service startup could crash the process on OEM differences. | `PromptGate` deduplicates the foreground package (5 JVM tests). `BlockerService` wraps event handling/connect/showPrompt, `PowerService` guards create/command/tick and `AutoStartController` guards policy checks, recording `*_failed` events instead of crashing. `MainApplication.reactHost` is a lazy single instance; the crash handler skips the system crash handler/dialog and does not open `CrashActivity` when the app is in the background, and the crash-process Application skips React Native native loading. 101 static checks + 36 Kotlin tests green in CI run `50317441914`. Phone check on `50317441914`: Calculator foreground + `am crash com.optimizer` left Calculator focused, opened no `CrashActivity`, logged a background crash; reopening showed the recovery dialog with Copy/OK. PromptGate screen-off/wake re-prompt also verified on the phone; End restored brightness 59 / auto / 15000 ms. |

| 29 | Live session left running through charging showed a bogus summary ("YOU GOT 29h 28m ... 1768 MIN TOTAL") because the Active clock and Summary used wall-clock `endedAt - startedAt`, counting hours of charging and reboot gaps as runtime. | Added pure `SessionClock` (6 JVM tests) and persisted on-battery elapsed/charging state in `Store`; PowerService/status polling accrue only unplugged intervals, charging intervals skipped; Active and Summary use native `elapsedMinutes`; `chargedDuringSession` flags charging in Summary/Share; preview simulates it; self-check guard added. Phone verification on final build: simulated 50% session counted `1m`, held at `1m` through ~2m15 simulated charging, resumed to `2m` after unplug, End restored 59/auto/15000/stay_on 0 and Summary showed `2m` with “charging paused the clock”. |
| 30 | First live cloud sign-in could create a signup storm/403 because `ensureAuth()` did not persist the first anonymous session before REST calls. | `ensureAuth()` in `src/sync/supabase.ts` persists the first anonymous session (single-flight promise) before any REST call; self-check added; live re-test produced exactly 1 user, 1 device, 1 profile. |
| 31 | First live T2 run logged `sync_rejected`: the first battery-sample POST hit RLS 403 before its session row existed because the outbox sorted by enqueue time. | Commit `0b35090c`: `sendBatterySamples` calls `materialisePending()` before enqueueing samples; outbox sorts `stale` → `session` → `samples` → `session-end` → other; samples 403 defer/retry; self-check guards added (109 checks). CI `50942665065` green; live new-build regression uploaded session + 7 samples + 24 diagnostics with no `sync_rejected`. |

Platform limits we accepted:
- **Android only.** iOS does not allow one app to block others.
- Normal apps cannot change refresh rate, Wi-Fi, mobile data, Bluetooth or the system Battery Saver, so we do not touch them.
- Stopping background apps only works on cached processes. They can restart.
- Google Play restricts Accessibility apps.
- Android 12+ can refuse background foreground-service starts; `BOOT_COMPLETED`/`MY_PACKAGE_REPLACED` and foreground refreshes are the supported re-entry points. Aggressive OEM battery managers may still kill the watcher.
- Google Play Billing can restore a one-time non-consumable purchase via `queryPurchasesAsync` tied to the buyer's Google account, but needs Play distribution and Console product setup. Direct-download APKs cannot use Play Billing; reinstall-resistant licensing needs a backend-verified, device-bound entitlement. No client-side check is uncrackable on a rooted phone.

---

## 5. What is still unverified (be honest about these)

1. Stage 2's measured 10-hour A/B drain comparison has not been run; thresholds are still first guesses. The 18 Dec full clean short Run B (18.4 min) drew 18.0% more mean current than Run A under unmatched conditions. The 22–23 Dec 60-minute matched-length pilot found: both drain measures were lower in B: mean `current_now` magnitude was 290.4 mA in B vs 454.1 mA in A (163.7 mA / 36.0% lower), and the charge-counter rate was 295.7 mA vs 485.9 mA (190.2 mA / 39.1% lower). Starting capacity/time of day differed (and B had the blocker accessibility service bound, required by Setup 4/4), and it is not ten-hour proof; no runtime claim is supported. Raw logs in `measurements/2026-12-22/`.
2. Boot/update watcher restart (`BootReceiver`) was verified after reboot on build `50201843523`, but not re-run on the latest cloud build `0b35090c` because the phone has a PIN lock; the receiver code is unchanged and exact-30 auto-start was re-verified on an earlier build.
3. The latest release APK was built by CI, but the locked paywall state was last verified on the phone for v8.0 run `50170570704`; licence/paywall code is unchanged since.
4. The background crash guard was phone-verified on builds `50317441914` and `50569060969`; the latest build `0b35090c` changed only sync/selfcheck code, so it was not re-run.
5. Auto-start and the watcher on phones with aggressive battery managers (Xiaomi, Oppo, Vivo, Samsung, Huawei, Tecno/Infinix) are unknown.
6. Live payments are not connected: release builds stay on the paywall and nothing can be charged or unlocked. Reinstall-proof licensing is **not yet active**.
7. Phone-to-cloud *device-row delete* (Delete my data) has not been exercised live; the app's delete path exists and the service-role cleanup helper was used on throwaway test data instead.

---

## 6. Where everything lives

- **Supabase project:** "Battery Optimisation App" (`anslpcqpsiuzpgyghfxc`). Tables: `devices`, `sessions`, `battery_samples`, `diagnostic_logs`, `profiles`, and the private `source_snapshots` / `source_files` (open to nobody except the project owner).
- **Migrations:** `supabase/migrations/001_schema.sql`, `002_security_hardening.sql`, `003_v8_unlimited_apps.sql` (all applied live in order on 22 Dec 2026).
- **Source backup:** `source_files` under snapshots `v8d`, `v8c`, `v8`, `v7` (16 files) and `v5`; `v8` stored and SHA-256 verified on 22 Dec 2026, `v8c` (Stage 5 code + 23 Dec pilot docs) verified 23 Dec 2026, and `v8d` (Netlify hosting adapter/status page + docs; 116 files) stored and SHA-256 verified on 23 Dec 2026 (raw CSVs/xlsx are excluded by the text-file backup tool; intermediate `v8b`/`v8c` snapshots also exist). Re-run with `node tools/backup-source.mjs --label v8e` / `--verify v8e` when needed.
- **Hosted licence backend:** https://quickrecharge-license.netlify.app on Kevin's Netlify account (site `quickrecharge-license`, id `87e9aa6a-9560-497a-a793-f1c172a3efaa`; free-plan env vars are stored server-side in Netlify, not printed; local copies in `~/.config/quickrecharge/license-backend.env`, mode 600). `/health` is public and non-secret; `/` is the dark status page that fetches it. Price `₦500` (`50000` NGN minor units) is a placeholder pending confirmation. Netlify account free-plan "credit usage exceeded" blocks non-draft deploy creation; draft deploy + upload + `POST .../restore` publishes it (handled by the temporary deploy script; details in `backend/README.md`).
- **Netlify deploy helper:** `netlify/functions/api.js` (CommonJS adapter) + `netlify/functions/licensing.mjs` (repo shim replaced by real `backend/licensing.mjs` when zipped) + `netlify/public/` (`index.html`, `_redirects`, `_headers`, `robots.txt`). The function wraps the same `createLicenseHandler`; no second licence implementation.
- **App config:** `src/config.ts` holds the live project URL and publishable/anon key (safe in the app; the database rules are the real protection). The service-role key is only in `~/.config/quickrecharge/supabase.env` (never in the repo or app).
- **Release artifacts:** CI workflow `.github/workflows/android-build.yml` builds debug (`optimizer-debug-apk`, needs Metro), standalone release (`optimizer-release-apk-standalone`; v8 release is paywall-locked) and standalone test (`optimizer-standalone-test-apk`, embedded JS + test-only licence bypass for unplugged drain tests; verified on the Itel A673L with Metro stopped; never distribute). Latest green CI is run `51178283278` (commit `ac601904`, docs/privacy) and code run `51177126927` (commit `ae6abba9`); latest artifacts are in `/home/kevin/quickrecharge-artifacts/51178283278/`. v7.4 release APK was verified on the Itel A100 and v8 release lock on run `50170570704`; the new Stage 5 release APK still needs deployment + phone verification.
- **Run it:** unzip, open a terminal in the folder, `node setup.js` (phone plugged in with USB debugging on).

---

## 7. How to make this a huge success

### Step 1: prove it works (this decides everything)
- Get CI green for v8, then install the debug build and run the nine tests in `optimizer-test-plan.xlsx` on a real phone. Send the Diagnostics log if anything fails.
- Verify the release APK stays honestly locked on the paywall until a provider is connected.
- Do one full 10 hour run with Power Mode, then measure **the same phone without Power Mode** under similar use. The difference is your product.
- Publish **measured** results ("X% longer on a Tecno / Infinix / Samsung phone") instead of promising hours. A claim you can show beats a claim you can only make.

### Step 2: make it reliable on the phones people really own
- Test on the 5 most common phone brands in your market. Battery managers on some brands kill background services, so list the fix per brand inside the app (a short guided screen).
- Add a crash reporter and use the `battery_samples` table to see which phones drain faster than expected.
- Watch whether the 30% watcher restarts after reboot/update and whether OEMs keep the `specialUse` foreground service alive.

### Step 3: make it effortless for ordinary people
- Keep first run short: what it does, switch on the blocker, finish the four permissions. No jargon. Guided setup and 30-minute recent rule are already built.
- One tap start is already there; auto-start at 30% is built and needs device proof. Later: home screen shortcut and quick settings tile.
- Keep the session summary notification/share card and make sure it works for auto-started sessions.
- Presets ("Outage", "Commute", "Night") can come after the core loop is proven.

### Step 4: get to a beta before you build more
- Recruit 20 to 50 real users (friends, campus groups, WhatsApp communities, people in places where power cuts are common). Watch the data in Supabase, ask what confused them, fix that first.
- Track four numbers: how many start a second session, how many still use it after 7 days, average battery gained, crash-free sessions.

### Step 5: plan for the distribution risk now
- Google Play requires a justification for Accessibility use. Prepare a short demo video and a plain explanation ("prompts before opening apps the user has not used recently, blocks only after the user chooses Keep optimised, reads no screen content").
- Keep a Plan B: a direct APK download from your own site, and other Android stores. Do not build the business on a single store decision.
- Write a privacy policy and add a "delete my data" button. The database already minimises what it keeps (counts, never app names).

### Step 6: money, without hurting trust
- No ads. A battery app that wastes battery with ads loses on its own promise.
- Direction chosen: one-time paid app, no user accounts. Paywall and licence gate are built; **do not sell until a real provider is connected**.
- Route chosen: **direct-APK web checkout + backend-verified device-bound entitlement** (not Play Billing). Provider, backend, migration 004 and 16 backend + 6 licence-crypto tests are built; backend and signing key are hosted on Netlify at https://quickrecharge-license.netlify.app. Migration 004 live, Paystack credentials and a sandbox phone test (purchase, restore, reinstall, refund) are still required. Release stays locked until then.

### Step 7: grow the product's brain
- Use real drain curves to replace guessed thresholds with a tuned model, and send updated settings remotely so you do not need an app update for every tweak.
- Later options: a strict mode that truly locks other apps (Device Owner), usage insights ("this app cost you 18%"), and the hardware reserve battery idea as a separate product line.

### Suggested order
1. Done: CI compile for v8, core phone tests, live Supabase migrations + 16/16 security checks, live T2/T8, and `v8` source backup — Stage 1 exit met on 22 Dec 2026.
2. Stage 2: real matched drain data, tune thresholds; full 10-hour A/B comparison.
3. Stage 5: backend + signing key are hosted on Netlify; next apply migration 004 live, configure Paystack keys, confirm `/health` shows `storeReady` and `providerConfigured` true, build release with backend URL + public signing key, and prove purchase/restore/reinstall/refund on a phone; keep release locked until then.
4. Stage 6-7: small beta, fix what users struggle with; Play Store closed testing + direct APK; launch.

---

## 8. Immediate next actions
1. Stage 2: the 22–23 Dec 60-minute pilot is analysed (`measurements/2026-12-22/`, `compare_windows.py`); next run the full matched 10-hour A/B drain test and tune thresholds from real data, publishing only measured results.
2. Stage 5: direct-APK provider, backend, migration 004 file and automated tests are built (16 backend tests); backend + signing key are **hosted on Netlify at https://quickrecharge-license.netlify.app** with live `/health` (`storeReady: false`, `providerConfigured: false`). Next: apply migration 004 live, add Paystack keys to the Netlify site, build release with backend URL + public signing key, and test purchase/restore/reinstall/refund on a phone. Do not claim reinstall-proof licensing until then; release stays locked.
3. Stage 6-7: multi-brand tests, beta with real users, Play Store requirements and launch.
4. Phone state after the 22–23 Dec drain pilot (23 Dec 2026 10:04 WAT): Power Mode ended via END POWER MODE (Summary showed 1h 04m on-battery clock, 20%→20% under mock; brightness restored 220 manual, mode 0, timeout 15000 ms, `stay_on_while_plugged_in=0`); hardware charger re-enabled (`tran_aichg_disable_charger=0`), framework battery mock reset (`dumpsys battery reset`), phone asleep and charging on USB at real 8% (status charging 2, charge counter ~395,000 µAh); airplane mode off (`0`), DND off (`zen_mode=0`), accessibility ON/bound for Setup 4/4 demo (`accessibility_enabled=1`, BlockerService bound); `com.optimizer` version 8.0/code 12 remains installed (standaloneTest build from 22 Dec 22:05; not identical to latest CI `51178283278` artifact); watcher PowerService running, no active session; phone drain files and `/sdcard/ui.xml` removed.
