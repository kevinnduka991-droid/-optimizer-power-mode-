# QuickRecharge / Power Mode — README

**An Android app that makes your battery last longer.** Version **v8.4 (code 16)**,
built on **31 Dec 2026**; code CI run **`52883725895`** (commit `7b4b208`) is
green, docs/tool-hardening CI run **`52889091811`** (commit `8ca4ce9`) is
green, and the report ms-fix + cleanup docs commit **`e3f1feb`** is green in
CI run **`52893368256`**. v8.4 makes
auto-start **exact-30 only** (the v8.3 catch-up below 30 that fired at 28% and
27% is removed) and adds the realistic daily-use A/B logger, protocol and
reporting tools. The phone verified below-30 waiting on a fresh install at 24%
and again at 18% after cleanup; the 24% session that appeared during phone use
was confirmed manual (`startLevel=24`), ended and settings restored, and the
v8.4 release APK was installed fresh waiting below 30 at the 31 Dec cleanup.
The daily tooling passed a short dry run at 18% (not proof), which exposed
and fixed a millisecond-timestamp bug in `tools/daily_use_report.py`. By 1 Jan
2027 the phone is charging on USB with the new deferred-start standaloneTest
APK; see the 1 Jan 2027 checkpoint at the top of this README.

> **The honest promise:** the target is **ten hours**, and **no app can guarantee
> ten hours**. QuickRecharge's job is to make the battery last measurably longer and
> steer toward that target. Publish measured results, never a promised number of
> hours.

> **Android only.** iOS does not let one app detect another app's launch or show
> an Allow / Keep prompt over it, so there is no iOS app and no Apple App Store
> listing. See **[`WEBSITE.md`](WEBSITE.md)** for the public website blueprint,
> marketing copy, store-listing copy and Play Store launch checklist.

> **Current checkpoint — 31 Dec 2026 (v8.4).** **Exact-30 auto-start only:**
> `AutoStartPolicy` now starts a session only when the phone is unplugged and
> the battery reads **exactly 30%**. A fresh install, watcher restart or boot
> at 28% (or any level below 30) waits for 30% — it no longer catches up at
> the first lower reading. The v8.3 bug that auto-started at 28% and 27% was
> the old `level <= 30` catch-up; it is removed and covered by 13 auto-start
> JVM tests (`AutoStartPolicyTest`, including `neverStartsAtFirstReadingBelowThirty`
> and `waitsBelowThirtyThenStartsWhenItReachesThirty`; 69 Kotlin tests total).
> **Daily-use proof (in progress, not yet run):** a standaloneTest-only
> `DailyLoggerService` records normal daily use (no wake lock, no battery mock,
> no forced charging; 60 s samples plus battery/screen events) alongside Power
> Mode active/auto-started state. `tools/daily_ab.sh`, `tools/daily_use_report.py`
> and `measurements/2026-12-31/DAILY_USE_PROTOCOL.md` define the paired
> protocol **A1 → B1 → A2 → B2**, minimum **two valid days per arm**, normal
> settings and no mid-day charging. No daily-use day has been started yet:
> the phone is at 18% with no charger connected; a short tooling-only dry run
> (labels A9/B9 at 18%, not evidence) exercised start/stop/pull/validate and
> fixed a millisecond-timestamp bug in the report. **Prior v8.3 checkpoint
> (unchanged and verified 31 Dec 2026): 30-day free trial + payments
> deliberately closed:** every fresh install gets 30 days free from first
> launch, evaluated on-device (`TrialPolicy`). No payment account or price is
> set up, so `PAYMENTS_OPEN = false` in `LicenseManager`; the paywall says
> **“Payments are not open yet”** and never starts checkout. When the trial
> ends the app locks, the 30% watcher stops and any active session is ended
> with settings restored. **Google AdMob fullscreen ad:** the GMA Next-Gen SDK
> (`ads-mobile-sdk:1.7.0`) shows a fullscreen interstitial first when Power
> Mode activates automatically at 30% and tries to bring the app up; if
> Android blocks that background start, the ad is shown the next time the app
> opens. Manual starts never show an ad, and no ad is shown while locked.
> Debug/standaloneTest builds use Google's test interstitial unit; release
> uses the owner's AdMob IDs (`ca-app-pub-5536959332977881`). The 31 Dec 2026
> phone run verified the fresh 30-day trial state, the honest payments-closed
> paywall, trial-expiry lockout (watcher stopped, active session ended and
> settings restored), locked-state ad skip, and automatic activation showing
> Google's test interstitial first while manual starts show no ad. Production
> AdMob serving/account registration is still unverified: the release owner
> unit was requested on activation but no production ad filled within the 7 s
> load window.
> **Prior v8.2 evidence stands:** Stage 1 remains closed (Supabase migrations
> 001–003 live, **16/16** security checks, T2/T8 live, `v8` snapshot verified);
> safe mode default + optional strict blocking was phone-verified on
> `51329904420`; the matched 10-hour v8.2 Run B (3,596 rows, 600.05 min,
> 100% → 69%, 29–30 Dec) vs the 27 Dec Run A baseline (3,597 rows, 600.07 min,
> 100% → 44%) measured **42.2% lower mean current draw (160.7 vs 277.9 mA)**,
> **44.8% lower charge-counter drain (155.0 vs 281.0 mA)** and **42.1% lower
> regression slope (167.2 vs 288.7 mA)** — projecting +12.6–14.5 h **in that
> one screen-on wake-lock scenario only, not a general guarantee**. Stage 5
> test-mode backend remains live at https://quickrecharge-license.netlify.app
> (migration `004` applied, Paystack **test** key, placeholder `₦500`) and was
> phone-tested on 30 Dec, but **in-app checkout is now deliberately disabled**
> until Kevin chooses a payment account, live key and final price. Public
> website https://quickreecharge.com stays untouched at deploy
> `6b2f03bffc97421ab70bb656` (owner instruction: do not edit the website; its
> privacy page still has pre-AdMob copy and needs owner approval to update).
> Credentials live only in mode-600 files under `~/.config/quickrecharge/`
> (`supabase.env`, `license-backend.env`, `paystack.env`, `supabase-pat.env`);
> never paste the service-role key, Paystack key, PAT or signing private key
> into chat or the repo.


> **Current checkpoint — 1 Jan 2027 22:00 WAT (v8.4, code 16).** **0/4 valid
> daily-use days; A1 attempt 6 is running.** Clean start **1 Jan 15:03:43 WAT
> at 99% unplugged** (meta `start_cap=99`, no-wakelock no-mock, mode off/watcher
> paused). **22:00 read-only mid-run check clean: 437 rows by 21:59:44 (438 at
> 22:00:44), 99→55%, elapsed 6.93 h, screen-on 4.97 h (322 interactive rows),
> 0 unlocks, max gap 93 s (0 gaps >180 s), charge counter 4,940,000→2,745,000
> µAh**; all plugged=0, charging=false, Discharging, active=false,
> auto_started=false; **0 charging rows, 0 active rows, 0 auto rows**;
> brightness 32/0/15000; phone Asleep; settings 32/0/15000/stay_on 0/auto_time
> 1. Host watcher `qrd-daily-watch` active **MainPID 184652** (status updated
> 22:00:44, rows=438, logger=running, stopfile=no; 0 UNREACHABLE entries since
> 18:07), TCP adb `192.168.0.149:5555` online over home Wi-Fi `MTN_4G_11A592`
> (phone `192.168.0.149`, host `wlp1s0 192.168.0.140`, hotspot OFF); mDNS
> `adb-152934558S004858`; watcher was unreachable 17:24–18:07 during the
> hotspot→home-Wi-Fi switch and restarted 18:07:12; `daily_watch.sh` now
> auto-resolves via mDNS and reconnects the active Wi-Fi profile if the host
> link drops. Host keep_awake pid 2308 + systemd-inhibit active; drain_active
> present; `qrd-charge-gate` and `quickrecharge-drain` inactive. Stop/pull/
> validate target unchanged **2 Jan 15:08:39 WAT** (24 h + 5 min; ~17.1 h
> remaining at 22:00) or phone stop file/≤10%. **Attempts 1–5 invalid and
> archived** under `measurements/2026-12-31/daily_invalid/`: attempts 1–3 HiOS
> Battery Lab cgroup freeze / Phone Master lock-screen cleanup force-stop /
> stale logger prefs; attempt 4 clean 98→15% over 16.58 h then laptop USB
> charging at 08:15 WAT (40 charging rows, stopped 08:47 at 25%, 17.1504 h);
> **attempt 5** clean 9 rows 11:31:50–11:37:50 at 96→95%, then laptop USB
> plugged at 11:38:23 WAT → 168 charging rows to 13:01:43 stop at 95%; 177
> rows, 1.4982 h, validator invalid; archived in `attempt5_usb_plugged/` with
> README; old phone files deleted. **Phone now:** Itel A673L / Android 15,
> **55% unplugged** at 21:59 WAT, on home Wi-Fi `MTN_4G_11A592`
> (`wlan0 192.168.0.149/24`, hotspot off), TCP adb online, keyguard locked
> (headless adb only), settings 32/0/15000, `stay_on_while_plugged_in=0`,
> `auto_time=1`; fresh **standaloneTest APK from green CI `52964500376`**
> (commit `1adafa56850e`, v8.4 code 16, SHA-256
> `f9d83bd9e2e725aca75ccf7b1676a71ee8a10669ef4fdd8d5df8eb18ab4ed6d5`,
> deferred start + `duration_min=1440`) installed 1 Jan 08:57. HiOS Battery
> Lab **No Restrictions**; Phone Master temporarily disabled-user
> (`enabled=3`) until A1–B2 finish. **Human action:** leave the phone
> unplugged, use it normally, keep phone + host on the same Wi-Fi (currently
> MTN_4G_11A592) or hotspot and host awake; **never reconnect any charger or
> laptop USB for the full 24 h** (attempts 4 and 5 both died on USB charging).
> OpenCode automation: 22:00 mid-run check completed (read-only, clean);
> stop/validation review 2 Jan 16:00 WAT. Local dashboard, protocol and
> attempts 1–5 archives pushed via GitHub API. The older 31 Dec checkpoints
> below are historical.

---

## 1. Status at a glance (1 Jan 2027) (31 Dec 2026)

| Item | State |
|---|---|
| App | **QuickRecharge** (formerly Optimizer), v8.4 / code 16, React Native + Kotlin, Android 8.0+ (API 24+) |
| Internal id | `com.optimizer` / `OptimizerModule` kept for now as the package/component placeholder; replace before Play submission |
| Latest pushed code | **v8.4 exact-30 auto-start + realistic daily-use A/B tools** (31 Dec 2026, commits `4433ad6` + `7b4b208`, plus docs/tool-hardening commit `8ca4ce9`): `AutoStartPolicy` starts only at exactly 30% unplugged (levels below 30 wait, no catch-up), notification/Setup/preview copy updated, 13 `AutoStartPolicyTest` tests (69 Kotlin total); standaloneTest `DailyLoggerService` (no wake lock/mock/forced charging, 60 s samples + battery/screen events, screen-on ms/unlocks/Power Mode state), `tools/daily_ab.sh` (A1→B1→A2→B2 start/status/stop/report/normal), `tools/daily_use_report.py` validation/report and `measurements/2026-12-31/DAILY_USE_PROTOCOL.md`; `8ca4ce9` adds v8.4 phone evidence and hardens the daily-use script/report (foreground control delivery, sleeping-phone wait, monotonic timestamps, manual-active/start-cap checks). Built on v8.3 (`9b85713`: 30-day trial, `PAYMENTS_OPEN = false`, AdMob activation ad). Website untouched at owner deploy `6b2f03bffc97421ab70bb656` |
| Latest green CI | **`52964500376`** (commit `1adafa56850e`) green: TypeScript, 140 static checks, 69 Kotlin tests, 24 backend/website tests, APKs; adds deferred-start/24 h duration standaloneTest tooling (APK SHA-256 `f9d83bd9…`, installed 1 Jan). Earlier v8.4 code CI `52883725895` / docs `52893368256` remain the v8.4 code build (release APK `bf54e380…` not updated). Local docs/dashboard/attempt archives pushed in `41058a16`. |
| Virtual device smoke | Run **`50352885803`** green: AOSP emulators **API 24, 30 and 35** installed, launched, bound the accessibility service and passed the background-crash guard |
| Stability (18–22 Dec 2026) | Background-service crashes no longer open a crash screen over another app; crash record committed synchronously; recovery dialog with **Copy**; `PromptGate` ignores repeated same-package window events; service callbacks guarded; lazy single `ReactHost`. **20 Dec:** app blocker status follows Android's global accessibility switch, and session runtime counts only on-battery minutes (charging pauses the clock and is never reported as achieved runtime). **22 Dec:** outbox priority ordering + `materialisePending()` before sample queue fix the live `sync_rejected` race. Phone verification in §5 |
| Real phone | Itel A673L / Android 15 (the only device tested end-to-end) |
| Core loop | Verified on Itel A673L: earlier 4/4 mandatory-accessibility setup and prompt Allow/Keep/Home/screen-off flow, exact-30 auto-start (earlier build `50272935406`), charging wait, manual-End suppression/re-arm, clamped power-control truth, End restore, notification End action, watcher health/restart, crash reporter, Delete my data. **23 Dec safe-mode default / optional strict flow phone-verified on CI `51329904420` standaloneTest APK** (accessibility-off 3/3 setup, exact-30 auto-start, safe launch, strict warning/opt-in, Allow/Keep, pause/resume via notification/tile/Setup/Active, tile silent-enable guard, Battery Saver settings launch, 220/0/15000 restore; details §5). **v8.4 change:** the old missed-crossing catch-up below 30 (which fired at 28%/27% in v8.3) is removed; fresh v8.4 install at real 24% waited without starting (below-30 phone check, §5); the 24% session that appeared during phone use was confirmed manual (`startLevel=24`), ended cleanly and settings restored, and the v8.4 release APK is installed fresh waiting below 30 at 18%; positive exact-30 start, charging-wait and suppression/re-arm re-test on v8.4 are pending a charger (unit tests cover the rule) |
| Daily-use proof | **0/4 valid days; A1 attempt 6 is running.** standaloneTest `DailyLoggerService`, `tools/daily_ab.sh`, `tools/daily_use_report.py`, `measurements/2026-12-31/DAILY_USE_PROTOCOL.md` (A1→B1→A2→B2, 2 valid days/arm minimum, normal settings, no wake lock/mock/charging, B must auto-start at exactly 30% with `start_level=30`). Attempts 1–5 invalid and archived in `measurements/2026-12-31/daily_invalid/` (attempt 5: clean 9 rows from 11:31:50 at 96%, then laptop USB plugged 11:38:23 WAT → 168 charging rows, stopped 13:01:43 at 95%, validator invalid; archived `attempt5_usb_plugged/`). Fresh standaloneTest APK CI `52964500376` (SHA-256 `f9d83bd9…`) installed 1 Jan 08:57; wall charger took phone 92→96%; gate armed A1 attempt 6 deferred 14:45:59, unplugged/woken → first row 15:03:43 at 99%; **22:00 read-only mid-run check clean: 437 rows by 21:59:44 (438 at 22:00:44), 99→55%, elapsed 6.93 h, screen-on 4.97 h, 0 unlocks, max gap 93 s, 0 charging/active/auto rows** (brightness 32/0/15000). Phone+host on home Wi-Fi MTN_4G_11A592 (phone 192.168.0.149, host 192.168.0.140; hotspot off); host watcher active MainPID 184652 (restored 18:07:12 after the 17:24–18:07 network switch) on 192.168.0.149:5555 with mDNS auto-discovery (adb-152934558S004858) + active-Wi-Fi reconnect; stop target 2 Jan 15:08:39 WAT (~17.1 h remaining at 22:00). Tooling dry run at 18% (A9/B9, not evidence) passed and fixed the report ms-timestamp bug. |
| Standalone test build | `optimizer-standalone-test-apk` embeds JS, loads with Metro stopped; test-only licence bypass isolated to `standaloneTest`; release stays locked |
| v8.3 trial + activation ad | **CI `52863677321` green and phone-verified 31 Dec 2026 on Itel A673L / Android 15** with the release and standaloneTest APKs. Fresh release showed `LICENCE 30D TRIAL`, `WATCHER ON`, `TRIAL ACTIVE` with 30 days left and `PAYMENTS ARE NOT OPEN YET` (no price/checkout). A real service auto-start at 28% showed `AUTO-STARTED AT 28%`, applied brightness 15 / timeout 30 s, and restored 32 / 0 / 300000 on End. Phone clock +31 days locked the app (`LOCKED · TRIAL ENDED`), stopped `PowerService`, ended the active session and restored 32 / 0 / 300000; `--ez auto_activation_ad true` while locked showed no ad. standaloneTest clean-state auto-start at 28% opened the Google test `Test Ad` full screen first, closing returned to MainActivity, manual start via `TestControlReceiver` showed no ad, and direct activation extra showed `Test Ad` without an orphan overlay. Release owner-unit activation was requested but no production ad filled within 7 s — AdMob serving/account verification remains open (§5, §11 T7) |
| Ten-hour measurement | **Matched 10-hour pair completed under v8.2 (one pair; repeat pending).** **27–28 Dec:** old v8.0 policy pair showed no saving (100→44% both; mean current −277.9 vs −279.8 mA) because brightness stayed 220 for 92.7% of Run B. **28–29 Dec:** v8.1 Run B improved mean current 14.9% (236.5 vs 277.9 mA) and counter 16.5% (234.5 vs 281.0 mA), projecting +3.2–3.5 h, but SAVER failed to apply brightness 135 at 80% (fixed in v8.2). **29–30 Dec v8.2 Run B vs 27 Dec Run A baseline:** Run B 3,596 rows / 600.05 min / 100→69%, brightness 15 (1,312 rows) and 30 (2,284 rows), 0 charging/positive-current/counter-rise rows; Run A 3,597 rows / 600.07 min / 100→44%, brightness 220. Mean `current_now` **160.7 vs 277.9 mA = 42.2% lower**; charge counter **155.0 vs 281.0 mA = 44.8% lower**; regression slope **167.2 vs 288.7 mA = 42.1% lower**; projections **31.11 vs 17.99 h (+13.12 h)**, **32.26 vs 17.80 h (+14.47 h)** and **29.91 vs 17.32 h (+12.59 h)**. One pair only; time of day differed, mock froze voltage/temp the whole run, screen-on wake-lock scenario, trimming not isolated, started via test receiver because phone was PIN-locked — supports more than 10 extra projected hours **in this scenario only, not as a general guarantee** (§3, `measurements/2026-12-29/`) |
| Cloud/Supabase | **Live and verified 22 Dec 2026** on project `anslpcqpsiuzpgyghfxc`: migrations 001–003 applied, **16/16 security checks passed**, live T2 passed (7 recent apps recorded as `allowed_app_count: 7`), live T8 passed (session + samples + diagnostics uploaded; payload keys counts/events only; offline queue drained 24 → 38 unique rows; no `sync_rejected` on build `0b35090c`; exactly 1 user/device/profile per fresh install), and the `v8` source snapshot is stored and fingerprint-verified (latest **`v8j`**, 149 files, id `1c655c48-4c26-45a8-8b61-c1d3cac198e5`, stored + SHA-256 verified 31 Dec 2026: v8.4 code + daily-use tools + report ms-timestamp fix + phone cleanup + docs; earlier `v8i` 149 files id `c61dcb77-6ba2-42c5-a3f8-4dd55e1ba232` verified 31 Dec 2026, `v8h` 145 files id `ebc1be54-1d81-4448-888b-794934624311` verified 31 Dec 2026, `v8g` 140 files id `8d48ef13-0392-4a1a-9063-2a22062112a5` verified 30 Dec 2026). Live credentials stay in `~/.config/quickrecharge/supabase.env`; the app ships only the publishable key |
| Payments | **Deliberately disabled in the app for v8.3 (`PAYMENTS_OPEN = false`)**: no payment account or final price is set up, so after the 30-day free trial the paywall says **“Payments are not open yet”** and no checkout/restore request is sent. The dormant direct-APK backend remains live at https://quickrecharge-license.netlify.app in **Paystack test mode** with migration `004` applied and placeholder `₦500` — not real pricing. Existing device-bound tokens still validate; the 30 Dec 2026 live test-mode purchase/revoke/reinstall phone evidence is historical (see §9). Debug/standaloneTest bypass the trial/licence gate for testing only |
| Public website | **Live pre-launch preview** at https://quickreecharge.com with customer service (AI chat + human form) and "Launching soon on Google Play" state; **restored unchanged** to deploy `6b2f03bffc97421ab70bb656` (owner instruction: do not touch the website). Its privacy page predates v8.3 ads/trial and must not be edited without owner approval. `npm run check` now **140 checks**, `npm run test:license` 24 tests (16 licence + 8 website support/Netlify) |
| Launch | **Not ready to publish or take money:** in-app payments are switched off (`PAYMENTS_OPEN = false`); no payment account, live key or final price is configured; release is debug-signed with placeholder `com.optimizer`; AdMob account/serving status is unverified; real release keystore/AAB, unique application id, Play Console listing and declarations are still required (plus Play policy declarations for ads and Accessibility). Apple App Store is not possible (Android only) |
| Phone after tests | **A1 attempt 6 running — see §8.** 1 Jan 2027 22:00 WAT: fresh standaloneTest APK CI `52964500376` (v8.4 code 16, SHA-256 `f9d83bd9…`) installed 08:57 WAT; `POST_NOTIFICATIONS` granted; settings 32 / mode 0 / timeout 15000 / `stay_on 0` / `auto_time 1`; active A1 attempt 6 logger files on phone (437 rows by 21:59, live 440 at 22:02:44); real **55% unplugged Discharging** (A1 running, Power Mode off, phone Asleep); home Wi-Fi `MTN_4G_11A592` (`wlan0 192.168.0.149`, host `wlp1s0 192.168.0.140`, hotspot off); TCP adb `192.168.0.149:5555` online without USB; host watcher active MainPID 184652 (restarted 18:07:12, status 22:00:44 rows=438 logger=running stopfile=no) with mDNS auto-discovery; keyguard locked. Battery Lab No Restrictions; Phone Master temporarily disabled (`enabled=3`) until A1–B2 finish. |

---

## 2. What Power Mode does

Power Mode governs **every launchable app** on the phone. There is **no allow list
and no six-app cap**.

| Feature | Behaviour |
|---|---|
| Safe mode (default) | Safe mode requires **no accessibility service**: the 30% watcher, exact auto-start, manual start, auto power control, settings restore, session clock and diagnostics all work with the three core permissions (screen control, background running, notifications). Apps open freely; optional strict blocking is off unless the user explicitly turns it on. |
| Recent window | In optional strict mode, apps opened or allowed in the last **30 minutes** open without a prompt. Opening one again refreshes its 30-minute window. The recent-use map stays in on-device `SharedPreferences`; package names never enter diagnostics or cloud telemetry. |
| Optional strict app blocking | Off by default (`strict_mode_enabled=false`). Turning it on shows an explicit warning about accessibility and interruptions; strict prompts only run when strict mode is on, accessibility is bound, a session is active and prompts are not paused. Any other launchable app gets a full-screen Accessibility overlay (`TYPE_ACCESSIBILITY_OVERLAY`, no `SYSTEM_ALERT_WINDOW` needed) explaining both choices. **Allow for 30 min** opens the app and records a fresh 30-minute window; **Keep optimised** sends it Home, increments Blocked and does not mark it recent. Home/screen-off/reconnect/teardown dismiss the prompt with no orphaned overlay. A repeated window event for the package already on screen is ignored by `PromptGate`. **Pause 30m / Resume prompts** is available from the session notification, Quick Settings tile and app UI; the tile never enables strict mode silently, and `StrictModePolicy` caps pauses at 24 h and resumes at expiry. Turning strict mode off or ending the session dismisses any prompt. |
| System Battery Saver | Android does not allow a normal app to toggle system Battery Saver. QuickRecharge reads and shows its state and opens `Settings.ACTION_BATTERY_SAVER_SETTINGS` for the user to switch it; it never claims to control it. |
| Automatic 30% start | The watcher starts when the app is opened (or after reboot/update via `BOOT_COMPLETED` / `MY_PACKAGE_REPLACED`) using a `specialUse` foreground service. Auto-start fires **only at exactly 30%** while unplugged (v8.4): levels above 30 never start, and levels below 30 wait for 30% again (no missed-crossing catch-up — a fresh install/restart at 28% shows `Auto-start waiting for 30%` instead of starting). Charging waits and shows the charge-to-30%/unplug copy. Manual **End** at or below 30% pauses auto-start until the battery rises above 30%; manual **Start** always works. |
| Auto power control | On battery Power Mode stays in BALANCED (brightness cap 30) above 80%, SAVER (15) at or below 80% or whenever projected runtime is behind the target, and CRITICAL (10) at or below 8% or with 30 m projected or less. It never relaxes to FULL while discharging (FULL only pauses control while charging). Lowers brightness (never brighter than the user's own setting), shortens screen timeout, trims cached background processes in SAVER/CRITICAL. Reads live fuel-gauge capacity when available under a frozen battery mock, verifies brightness/timeout writes and records failure diagnostics. Restores the user's exact brightness mode, brightness and timeout on End, when charging, and via the notification **End** action. |
| Truthful UI | Active screen shows the values actually applied on the phone (clamped via `PowerPolicy.effectiveBrightness` / `effectiveTimeoutMs` and `PowerController.currentSettings`), the real level name and `TRIMMING` / `NORMAL` for background state. Ending immediately refreshes the 30% notification. |
| Always allowed | Dialer, SMS, keyboard/IME, Settings, launcher, System UI, permission dialogs and system overlays are never blocked or prompted. |
| Trial & licence gate | Every fresh install gets a **30-day free trial** from first launch, stored on-device (`trial_started_at`); Delete my data keeps the timestamp so it cannot reset the trial. `LicenseManager` unlocks while the trial is active or a valid stored entitlement exists (debug/standaloneTest bypass for testing only). `PAYMENTS_OPEN = false`: purchase/restore return **“Payments are not open yet”** without contacting the backend. After 30 days the app shows the locked paywall, the 30% watcher stops and any active session is ended with settings restored. The dormant direct-APK Paystack backend + EC P-256 token code remains in the project for later. No accounts. |
| Activation fullscreen ad | On **automatic activation at 30%**, `PowerService` sets a pending flag and asks Android to bring `MainActivity` up; the app shows a dark QuickRecharge overlay while a Google AdMob interstitial (GMA Next-Gen SDK `1.7.0`) loads, then the fullscreen ad first, then continues into the app. If Android blocks the background open, the next app open shows the pending ad. If loading fails/times out (~7 s budget) the app proceeds without an ad. **Manual starts never show an ad** and no ad is shown while locked. Release uses the owner AdMob app/unit IDs; debug and standaloneTest use Google’s official test interstitial unit. The SDK initialises lazily only when an activation ad is requested; the app sends only the standard ad request (no app list, recent timestamps, battery readings or screen content). |
| Session clock | 30-dot matrix, one dot per 20 minutes at the 10-hour target. Counts only **on-battery** minutes while Power Mode is active: charging pauses power control and the clock, and the session summary marks when charging occurred (so charging time is never shown as runtime achieved). The session keeps running after the target is reached. |
| Diagnostics | Local log of event names and counts, readable labels + raw codes, capped at 200 events. Never stores app/package names, screen content, keystrokes or locations. “Send log” shares/queues counts only. |
| Privacy & data screen | Plain-language list of what is stored on the phone and what can leave it, cloud status (`Local only` when unconfigured), crash-report opt-in, and **Delete my data**. |
| Crash reporting | Local ring buffer of the last 5 crashes (class, message, stack) for copy/share; crash upload events (`crash:<class>`) are recorded **only after opt-in** (off by default). Crash records are committed synchronously before the process dies. A crash screen opens **only while QuickRecharge itself is in front**; a background service crash never pulls a full-screen task over another app. Reopening after a crash shows a recovery dialog with **Copy** for the full stack. Full stack traces stay on the phone. |
| Delete my data | Stops session + watcher, restores original display settings, wipes recent-use map, session/snapshot, samples, diagnostics, crashes and auto-start suppression, clears AsyncStorage/sync queue, asks configured cloud to delete the device row, **keeps the purchase entitlement** (proof of payment, not personal data), and leaves the watcher paused until Start or **Restart watcher**. |
| Watcher health / OEM help | Persisted watcher tick + 3-minute stale check, visible on Setup, Diagnostics and Keep alive. Keep alive shows per-brand keep-alive steps (Itel/Tecno/Infinix, Xiaomi/Redmi/POCO, Samsung, Oppo/Realme/OnePlus, Vivo/iQOO, Huawei/Honor, stock Android) with explicit “not yet verified” wording for untested brands, plus **Restart watcher** and battery/app-info shortcuts. |

**Deliberately not touched** (normal apps cannot): refresh rate, Wi-Fi, mobile
data, Bluetooth, and switching system Battery Saver (the app only reads its
state and opens the system settings screen). **Android limits:** background FGS
starts are restricted on Android 12+; OEM battery managers can still kill the
watcher. Cached apps trimmed can restart. No client-side licence check is
uncrackable on a rooted phone.

---

## 3. Measurement: what the battery actually did

The test phone is an **Itel A673L / Android 15** with a 5,000 mAh design battery.
Raw logs are kept in [`measurements/2026-12-18/`](measurements/2026-12-18/) (18 Dec
short runs), [`measurements/2026-12-22/`](measurements/2026-12-22/) (22–23 Dec
60-minute pilot), [`measurements/2026-12-27/`](measurements/2026-12-27/) (first
valid 10-hour A/B under the old policy, preserved),
[`measurements/2026-12-28/`](measurements/2026-12-28/) (v8.1 policy Run B) and
[`measurements/2026-12-29/`](measurements/2026-12-29/) (v8.2 policy Run B).

### 29–30 Dec 2026 matched 10-hour A/B — v8.2 low-brightness policy

After the v8.1 run (`measurements/2026-12-28/`), v8.2 fixed the
control-application gap and lowered the policy caps: `BatteryReader` prefers
the live `BATTERY_PROPERTY_CAPACITY` fuel-gauge level when the sticky battery
broadcast is frozen by the mock, `PowerController` reads back each brightness/
timeout write and records failure diagnostics instead of assuming success, the
drain CSV records the real plugged/charging state, and the caps become
**BALANCED 30 / SAVER 15 / CRITICAL 10** (out of 255). Version 8.2 / code 14.
The gated standaloneTest logger protocol was unchanged (15-column CSV, 10 s
rows, screen wake lock, hardware charging disabled via sysfs, safe mode with
strict blocking off, 220 manual brightness baseline in both runs).

- **Run A (Power Mode OFF, reused untouched from 27–28 Dec):** 3,597 rows,
  20:35:43–06:35:47 WAT, 600.07 min, 100% → 44%, brightness 220 throughout,
  mean `current_now` −277.9 mA, charge counter 4,995,000 → 2,185,000 µAh
  (−2,810 mAh; 281.0 mA endpoint), regression slope 288.7 mA. SHA-256
  `fe412e99…`.
- **Run B (Power Mode ON, v8.2):** 3,596 rows, 29 Dec 19:06:38 → 30 Dec
  05:06:41 WAT, 600.05 min, 100% → 69%; applied brightness **15** for 1,312
  rows and **30** for 2,284 rows; timeout stayed 15000 ms (original timeout,
  never lengthened). Mean `current_now` −160.7 mA (median −130.0, SD 88.4,
  min −1088, max −76), charge counter 5,000,000 → 3,450,000 µAh (−1,550 mAh;
  155.0 mA endpoint), regression slope 167.2 mA. Every row `active=true`,
  `charging=false`, `interactive=true`, `Discharging`; max gap 11 s; 0
  positive-current rows, 0 counter increases, 0 charging rows. SHA-256
  `d6186369…`. The session started via the standaloneTest `TestControlReceiver`
  because the phone was secure-locked (same app code/policy as a UI tap).
- **Result:** mean current magnitude **117.2 mA / 42.2% lower** in B;
  charge-counter endpoint **126.0 mA / 44.8% lower**; regression slope
  **121.6 mA / 42.1% lower**; capacity drop 31 points vs 56 points over 10 h.
  Projections: **31.11 h vs 17.99 h (+13.12 h, +73.0%)** from mean current;
  **32.26 h vs 17.80 h (+14.47 h, +81.3%)** from charge counter;
  **29.91 h vs 17.32 h (+12.59 h, +72.7%)** from regression slope. **In this
  one screen-on wake-lock scenario the projected gain exceeds 10 hours, but
  this is a single-pair projection — not a general guarantee.**
- **Observed policy timeline:** 19:06–19:16 SAVER 15 (59 rows, ~9.7 min,
  100→100 — pre-evidence `level × 4` projection trailed the target),
  19:16–01:36 BALANCED 30 (2,278 rows, ~380.1 min, 100→81%), 01:36:44–01:37:34
  SAVER 30 (6 rows, ~0.8 min, 80%), 01:37:44–05:06 SAVER 15 (1,253 rows,
  ~209.0 min, 80→69%). At 80% the policy switched to `saver` and applied
  brightness dropped 30→15 within ~60 s, confirming the v8.1 gap is fixed.
- **Limits:** one pair only; time of day differed slightly (A 20:35–06:35, B
  19:06–05:06 WAT); battery mock froze voltage/temp at 4,391,000 µV / 354 raw
  for the entire Run B (not usable for thermal comparison); wake-lock screen-on
  scenario; trimming impact not isolated (`recent_count=0`); phone was
  PIN-locked so the run started via the test receiver; different phone models,
  real use and lower-brightness baselines are untested. The 29 Dec partial run
  at 41% (`measurements/2026-12-29/aborted_partial_41pct/`) was stopped by hand
  and is **not** a result. Host Wi-Fi adb dropped at 04:51 WAT and the session
  stayed active until ended by receiver at 67% after adb returned (69→67 is
  outside the CSV); the orchestrator and dashboard were hardened afterwards.
  Full write-up in
  [`measurements/2026-12-29/README.md`](measurements/2026-12-29/README.md).

### 28–29 Dec 2026 matched 10-hour A/B — rewritten Power Policy (v8.1, superseded by v8.2 above)

After the 27–28 Dec pair showed no saving under the old policy (see
`measurements/2026-12-27/README.md`), `PowerPolicy` was rewritten to conserve
for the whole on-battery session: BALANCED (200 / 45 s, no trim) above 80%,
SAVER (135 / 30 s + trim) at ≤80% or when projected runtime trails the target,
CRITICAL (80 / 15 s + trim) at ≤8% or ≤30 m projected, and FULL only while
charging. Version bumped to v8.1 / code 13. The gated standaloneTest logger
protocol was unchanged (15-column CSV, 10 s rows, screen wake lock, hardware
charging disabled via sysfs, safe mode with strict blocking off).

- **Run A (Power Mode OFF, reused untouched from 27–28 Dec):** 3,597 rows,
  20:35:43–06:35:47 WAT, 600.07 min, 100% → 44%, brightness 220 throughout,
  mean `current_now` −277.9 mA, charge counter 4,995,000 → 2,185,000 µAh
  (−2,810 mAh; 281.0 mA endpoint), regression slope 288.7 mA. SHA-256
  `fe412e99…`.
- **Run B (Power Mode ON, v8.1):** 3,597 rows, 28 Dec 23:58:55 → 29 Dec
  09:58:58 WAT, 600.05 min, 100% → 53%, brightness 200 for 2,950 rows
  (492.1 min) and 135 for 647 rows (107.8 min); timeout stayed 15000 ms
  (original timeout, never lengthened). Mean `current_now` −236.5 mA, charge
  counter 5,000,000 → 2,655,000 µAh (−2,345 mAh; 234.5 mA endpoint),
  regression slope 245.3 mA. Every row `active=true`, `charging=false`,
  `interactive=true`, `Discharging`; max gap 11 s; 0 positive-current rows,
  0 counter increases. SHA-256 `7ef6f136…`.
- **Result:** mean current magnitude **41.5 mA / 14.9% lower** in B;
  charge-counter endpoint **46.5 mA / 16.5% lower**; regression slope
  **43.4 mA / 15.0% lower**; capacity drop 47% vs 56% over 10 h. Projections:
  **21.14 h vs 17.99 h (+3.15 h, +17.5%)** from mean current;
  **21.32 h vs 17.80 h (+3.52 h, +19.8%)** from charge counter. This was a
  real measured saving in this screen-on scenario under the v8.1 caps — not a
  10-hour increase at those caps; v8.2 later lowered brightness and measured
  more (see above).
- **Observed policy timeline:** 23:58–00:07 SAVER 135 (8.7 min), 00:07–04:27
  BALANCED 200 (259.8 min, 100→81%), 04:27–08:19 SAVER policy but applied
  brightness stayed **200** (232.0 min, 80→61%), 08:20–09:58 SAVER 135
  (98.9 min, 61→53%). The SAVER brightness change did not apply at 80%; it
  changed at 08:20:02 when the host-reboot resume path ran `dumpsys battery
  reset` and triggered a refresh. Fixed in v8.2 (live fuel-gauge capacity +
  verified writes), verified in the 29–30 Dec run above.
- **Limits:** one pair only; time of day differed (A overnight, B night +
  morning); wake-lock screen-on scenario; battery mock froze voltage/temp until
  08:20; trimming impact not isolated; SAVER brightness gap above. Full
  write-up in [`measurements/2026-12-28/README.md`](measurements/2026-12-28/README.md).

### 22–23 Dec 2026 matched-length 60-minute pilot

After the 18 Dec short runs, a longer pilot was logged on the same Itel A673L /
Android 15 with the gated `standaloneTest` in-app drain logger (15-column CSV,
10-second rows, screen held awake by the logger's wake lock):

- **Run A (Power Mode OFF):** 22 Dec 22:31:04–23:52:38 WAT, 490 rows /
  81.6 min; the comparison uses its **first 60 minutes** (360 rows,
  22:31:04–23:30:57 WAT), capacity 34% → 24%, brightness 220 manual, timeout
  15000 ms. The full log is kept; its later 21.6 minutes are not used.
- **Run B (Power Mode ON):** 23 Dec 09:00:06–09:59:58 WAT, first 60 minutes
  (360 rows / 59.9 min; raw file 361 rows / 60.0 min through 10:00:08 WAT),
  physical capacity 14% → 8%. Framework battery mock at
  20% unplugged held Power Mode in `SAVER`: brightness clamped 220 → 135
  manual, timeout stayed 15000 ms; all rows `active=true`, `charging=false`,
  `interactive=true`, status `Discharging`. The CSV `policy` column is derived
  from the real capacity and reads `critical` in 87 rows and `saver` in 273 rows; the applied `brightness`
  column stayed 135 in every row.
- **Charging state / conditions:** both runs were on USB (for adb) with the
  charger disabled in hardware via sysfs
  (`/sys/devices/platform/charger-manager/tran_aichg_disable_charger=1`), so
  the phone was discharging in both windows. Starting physical capacity (34%
  vs 14%) and time of day differed, and Run B had the App blocker
  accessibility service bound (under the old mandatory Setup 4/4 gate; strict
  app blocking is now optional and off by default) while
  Run A was a Power Mode OFF baseline; the CSV `voltage` and `temp` columns
  come from the sticky framework battery broadcast and are constant under the
  mock (3764 mV / 372 raw in A), so they are not usable as condition evidence.
- **Command:**
  `python3 measurements/2026-12-18/compare_windows.py measurements/2026-12-22/drain_A_sys.csv measurements/2026-12-22/drain_B_sys.csv 60`
  (raw logs and full output in [`measurements/2026-12-22/`](measurements/2026-12-22/)).

| Metric | Run A first 60 min — Power Mode OFF | Run B 60 min — Power Mode ON |
|---|---|---|
| Duration / samples | 59.9 min / 360 | 59.9 min / 360 |
| Clock (WAT) | 22:31:04–23:30:57 (22 Dec) | 09:00:06–09:59:58 (23 Dec) |
| Capacity reading | 34% → 24% | 14% → 8% |
| `current_now` mean (min…max) | **−454.1 mA** (−1138 … −239) | **-290.4 mA** (-868.0 … -190.0) |
| `current_now` projected @5000 mAh | 11.01 h | 17.22 h |
| `charge_counter` change | 1,700,000 → 1,215,000 µAh = **485.0 mAh** (485.9 mA endpoint) | 700,000 → 405,000 µAh = **295.0 mAh** (295.7 mA endpoint) |
| Projection from charge counter | 10.29 h | 16.91 h |
| Brightness applied | 220 manual | 135 manual (clamped) |
| Timeout applied | 15000 ms | 15000 ms |

**Pilot result (60 minutes, not ten hours):** both drain measures were lower in B: mean `current_now` magnitude was 290.4 mA in B vs 454.1 mA in A (163.7 mA / 36.0% lower), and the charge-counter rate was 295.7 mA vs 485.9 mA (190.2 mA / 39.1% lower).

Both logged drain measures moved in the same direction: lower mean current draw and a slower charge-counter fall in B, consistent with the brightness clamp (220 → 135) and SAVER policy trimming. That is evidence that the intervention reduced draw under these pilot conditions, but it is not a ten-hour result and not a promise of hours. Both windows used the same phone and the same 15-column
in-app drain logger, but starting capacity differed (34% vs 14%), time
of day differed, and the framework battery mock + sysfs charger disable are not
a bare unplugged phone. It gives directional evidence only; thresholds remain
first guesses, no guaranteed hours are claimed. A full matched ten-hour A/B
was subsequently completed — see the 29–30 Dec v8.2 result above.

### 24–25 Dec 2026 ten-hour attempts — invalid, not results

Two attempted full ten-hour runs were stopped/aborted and are **not** valid
measurements:

- **24 Dec Run A (Power Mode OFF):** 3,499 rows over ~10 h, but the phone stayed
  at **100%** and the charge counter stayed pinned at 5,000,000 µAh. The vendor
  charger service reset `/sys/devices/platform/charger-manager/tran_aichg_disable_charger`
  back to `0` within seconds of the battery-mock commands, so the phone never
  actually discharged; the script wrote `1` once and never rechecked.
- **24 Dec Run B:** the script started Run B, but Power Mode never became
  active (all 60 rows `active=false`, `policy=off`); the run was disarmed after
  9.8 min.
- **25 Dec corrected Run A:** after a 5 s charger-service settle and charger
  disable confirmation, Run A armed at 01:34:04 WAT and wrote 5 rows; it was
  stopped by hand at 01:35:55 WAT to work on the website first. Not a
  measurement.

The corrected orchestrator waits for the charger service to settle, disables
hardware charging, reasserts the node every 60 s, and aborts early unless the
charge counter falls by at least 2,000 µAh in the first 3 minutes. Run B also
verifies the Active screen after tapping Start and requires `active=true` in
the CSV. The invalid/stopped raw logs are kept locally under
`measurements/2026-12-24/invalid/` and `measurements/2026-12-25/stopped/`
(not committed and never used in any result). After the stop the phone was
restored: charger re-enabled (`0`), battery mock reset, lock-screen timeout
restored to `null`, phone-side guard killed, drain files cleared; stored
settings brightness 220 manual, timeout 15000 ms, no active session.

### 18 Dec 2026 short runs (not ten hours)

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
   conditions (and multiple pairs) was still required after these 18 Dec short
   runs; a matched 10-hour v8.2 pair was completed 29–30 Dec (see above), but
   repeat pairs, real-use and multi-brand tests remain, so thresholds stay
   first guesses and no general 10-hour guarantee is justified.
6. The 29h 28m summary shown on 20 Dec after charging was wall-clock time since
   session start and is invalid; the clock fix excludes charging from both the
   Active screen and Summary card. Raw drain logs are unaffected.

---

### Realistic daily-use A/B (v8.4) — protocol ready, no days yet

The 10-hour pair above used a screen-on wake-lock drain logger with manual
brightness 220 and disabled charging. That is useful for a controlled screen-on
comparison, **not daily-use proof**. For the real promise, v8.4 adds a paired
normal-use protocol and test-only logger
([`measurements/2026-12-31/DAILY_USE_PROTOCOL.md`](measurements/2026-12-31/DAILY_USE_PROTOCOL.md)):

- **Arms and run order:** **A1 → B1 → A2 → B2**; minimum **two valid days per
  arm**. A = Power Mode off (watcher stopped, only the neutral logger); B =
  normal safe-mode Power Mode (watcher armed, auto-start only at exactly 30%).
- **Phone controls:** same Itel A673L / Android 15, same build/Android, normal
  settings (brightness 32 manual, 15 s timeout, strict off, accessibility off,
  Battery Saver off), no wake lock, no battery mock, no forced charging, no
  mid-day charger; start at 95–100% unplugged, run ≥24 h or until ≤10%.
- **Logger (`DailyLoggerService`, standaloneTest only):** 60 s samples plus
  throttled battery/screen events; records real `cap`, `charge_counter`,
  `current_now`, voltage, temperature, plugged/charging, brightness/timeout,
  interactive, cumulative `screen_on_ms`, unlocks, and Power Mode
  `active` / `auto_started` / `start_level` / `elapsed_minutes`.
  No wake lock, no battery mock.
- **Tools:** `tools/daily_ab.sh start A1|B1|A2|B2`, `status`, `stop`, `report`,
  `normal`; `tools/daily_use_report.py validate FILE` and `report DIR` compute
  discharge segments, screen-on hours, unlocks, mean current on/off, mAh and
  % per discharge hour, mAh per screen-on hour, low-zone active rows, max gaps
  and auto-start level. Validation automatically rejects charging rows,
  starts below 95%, <23 h without ending ≤10%, A with any active/auto row, B
  without auto-start, B auto-start `start_level` other than 30, and B with
  manual active rows.
- **Status:** tooling is built (CI `52883725895`, 140 static checks, 69 Kotlin
  tests) and passed a short tooling-only dry run on the phone at 18%
  (`DAILY_ALLOW_LOW=1`, labels A9/B9, `/tmp` output, **not evidence**): the
  logger wrote real samples, `daily_ab.sh` foregrounded the app, started and
  stopped the logger, pulled CSV/meta/stop and validated, B9 confirmed no
  auto-start at 18%, and `normal` restored the watcher. That dry run exposed
  and fixed a report bug: `unix_time` is in milliseconds and was being treated
  as seconds (a 77 s log showed as 21.41 h); values above `100_000_000_000`
  are now divided by 1000, and synthetic ms/seconds 24 h CSVs both validate at
  23.9833 h. **However, no daily-use day has been started.** The phone is at
  18% with no charger connected. Do not present anything as daily-use proof
  until at least two valid days per arm exist; report each day's usage
  measures and limits. Even then it is one phone's normal-use sample, not a
  general guarantee.

## 4. Everything built so far, by roadmap stage

`ROADMAP.md` holds the full plan and exit criteria. Summary:

| Stage | Focus | Current status |
|---|---|---|
| 0 | Baseline truth: v8 compiled, release lock, core flows | **Done on Itel A673L / Android 15** |
| 1 | Core loop hardening: 30% auto-start, suppression, boot, prompt lifecycle, UI truth, live Supabase | **Exit met 22 Dec 2026** — live migrations 001–003, 16/16 security checks, T2/T8 passed live, `v8` source snapshot uploaded/verified |
| 2 | Measure and tune: 10-hour A/B drain, daily-use A/B, thresholds from data | **One completed matched 10-hour pair under v8.2 — repeat pairs pending. Daily-use A/B tools built (v8.4), no days run yet.** Old v8.0 policy pair (27–28 Dec) showed no saving; v8.1 pair (28–29 Dec) cut mean current 14.9% but exposed a SAVER brightness-application gap; v8.2 fixed it (live capacity + verified writes) and lowered caps to 30/15/10. New Run B 29–30 Dec vs valid Run A baseline: mean current **160.7 vs 277.9 mA (42.2% lower)**; charge counter **155.0 vs 281.0 mA (44.8% lower)**; 100→69% vs 100→44%; projections **+12.6–14.5 h** in this screen-on wake-lock scenario. One pair, time of day differed, mock froze voltage/temp all run, trimming not isolated — supports >10 extra projected hours **in this scenario only, not a general guarantee**. v8.4 realistic daily-use A/B (protocol + logger + report, A1→B1→A2→B2, 2 valid days/arm) is ready, passed a short tooling-only dry run at 18% (not evidence), and is blocked by no charger (phone 18%, clean release install) |
| 3 | Trust and privacy: crash reporting, privacy policy, Delete my data | **Built, CI green, phone-verified on standalone test builds; live cloud upload/offline queue/retry verified 22 Dec; live in-app cloud device-row delete not yet exercised** |
| 4 | OEM resilience: watcher health, per-brand guide, restart path | **Built, CI green, Itel watcher health/restart verified; multi-brand survival unverified/unavailable** |
| 5 | Payments: real provider, restore, reinstall/re-download | **Test-mode exit met 30 Dec 2026** — backend live on Netlify with migration 004 applied + Paystack test key (`/health` true/true, placeholder ₦500); release APK phone-tested: purchase via hosted test checkout + webhook → Restore unlock, offline relaunch stays unlocked, admin revoke → Refresh locks, uninstall/reinstall locked with new key. **Pending:** live Paystack key, real `refund.processed` delivery observed, final price + first-month promo, release keystore/app id |
| 6 | Onboarding / UX polish: setup clarity, safe-mode default, optional strict blocking + prompt pause, Battery Saver guidance, notification End action | **23 Dec safe-mode change has green CI `51329904420` (TypeScript, 123 static checks, 55 JVM tests, 16 backend tests, APKs) and is now phone-verified on Itel A673L / Android 15** (accessibility-off 3/3 setup, exact-30 auto-start, strict warning/opt-in, Allow/Keep, pause/resume via notification/tile/Setup/Active, tile no-silent-enable, Battery Saver settings launch, exact restore; §5). **v8.4:** below-30 notification/Setup copy `Auto-start waiting for 30%` verified on fresh install at 24% and on the clean release install at 18%; preview has `Simulate drop to 28%`. v8.3 trial/payments-closed screens + AdMob activation flow CI `52863677321` green and phone-verified 31 Dec 2026 (Google test `Test Ad` first on automatic activation, no ad on manual start or while locked; release owner unit no production fill within 7 s — AdMob serving/account verification open) |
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

- **Safe mode by default (23 Dec 2026):** Setup is now 3 core steps (screen
  control, background running, notifications) and needs no accessibility;
  `AutoStartController` no longer gates on accessibility and `startSession` no
  longer rejects `blocker_off`. Accessibility is optional advanced strict mode
  behind a confirmation warning. `StrictModePolicy` (7 JVM tests) governs
  active/strict/paused/expiry; `BlockerService` records recent-use locally and
  only prompts when strict mode is active; turning strict off/pausing sends a
  broadcast that dismisses any prompt. Prompt pause (30 min default) works from
  the PowerService notification action, `StrictBlockerTileService` Quick
  Settings tile, Setup and Active screens; diagnostics/status show strict,
  accessibility-optional and paused truth. `openBatterySaverSettings` exposes
  Android Battery Saver state and opens system settings without pretending to
  toggle it; Setup, Active and Diagnostics show honest copy.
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

### Verified on Itel A673L / Android 15 (18–22 Dec 2026)

- **Live Supabase / Stage 1 exit (22 Dec 2026):** database rebuilt live from
  migrations `001`–`003`; **16/16** security checks passed and throwaway data
  was cleaned up. First-signin fix verified live: exactly **1 user, 1 device,
  1 profile**. **T2 live (build `945bebf9`):** opened 7 apps before start,
  Active showed `7 RECENT APPS`, cloud session `d24d2704…` had
  `allowed_app_count: 7`; reopening all 7 prompted none; unused VLC got Allow
  (`prompt_allowed`), unused Shazam got Keep optimised (Home, `blocked`) and
  relaunching Shazam prompted again; session completed with 7
  `battery_samples` and 71 diagnostics. **T8 live (builds `945bebf9` and
  `0b35090c`):** diagnostic payload keys were only `at,count,event,schema` (no
  package/app/screen strings); airplane-mode **SEND LOG** queued 1 item
  (38 rows, `sync_offline`); restoring network and retrying/auto-flushing
  uploaded the queue (`sync_flushed`), cloud `diagnostic_logs` went **24 → 38**
  unique rows with no duplicates. The first live run exposed a sample-before-
  session RLS race (`sync_rejected`); fixed in commit `0b35090c` (outbox
  priority + `materialisePending()` before sample enqueue). New-build fresh
  regression: 7 apps, active session `b8898218…` with `allowed_app_count: 7`,
  7 battery samples and 24 diagnostics uploaded with **no `sync_rejected`**,
  then session completed with `start_level`/`end_level` 47. All live test
  rows were cleaned before the new-build run; the final `v8` source snapshot is
  stored and fingerprint-verified.
- **CI/build:** the Netlify deployment commit adds `netlify/functions/api.js`,
  the status page and 3 adapter tests (**119 static checks, 16 backend licence
  tests** locally; CI runs on push). Earlier green code CI run `51177126927`
  (commit `ae6abba9`) had TypeScript, **118 static checks**, 48 Kotlin unit
  tests, 13 backend licence tests, debug APK, standalone release APK and
  standalone test APK. Earlier runs: `50569060969` (105 checks / 42 tests),
  `50352887100` (101 checks / 36 tests), `50380236409` (gated drain logger) and
  `50317441914` (stability phone build).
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
  500 mA USB issue fixed); manual End at ≤30 suppression + re-arm above 30;
  manual Start while suppressed; boot restart on build `50201843523`;
  brightness/timeout apply and exact restore; clamped UI values (`23%` /
  `15 s` case, `TRIMMING`); force-stop recovery; prompt
  Allow/Keep/Home/screen-off/reconnect lifecycle. **The earlier
  missed-crossing catch-up at 29 was removed in v8.4** — it caused the v8.3
  auto-starts at 28% and 27%; see issue 47/§5 v8.4 below.
- **23 Dec safe-mode default + optional strict blocking phone verification
  (CI run `51329904420` standaloneTest APK, v8.0/code 12, Itel A673L /
  Android 15):** fresh install with accessibility off — Setup showed **3 / 3
  ON**, "Safe mode is ready", **STRICT APP BLOCKING OFF · SAFE DEFAULT** and
  SYSTEM BATTERY SAVER OFF; watcher notification present. Mock battery at 31%
  unplugged did not start (brightness 220); at exactly **30%** it auto-started
  within ~1 min with `10h 00m left` / `Battery 30% • SAVER`, brightness clamped
  **220 → 135**, timeout 15000, `stay_on_while_plugged_in=0`, Active showed
  **AUTO-STARTED AT 30%** and safe banner; unused Calculator opened freely with
  no overlay; Battery Saver button opened Android's
  `Settings$BatterySaverSettingsActivity` and Back returned. Tapping TURN ON
  STRICT MODE… showed the warning dialog; TURN ON opened Android accessibility
  settings (`accessibility_enabled=0` → bound BlockerService via adb); strict
  then showed ACTIVE. With strict active and an active session: unused
  Calculator prompt **Allow for 30 min** opened it and recorded Recent
  (reopening free); unused Spotify prompt displayed; unused Notebook prompt
  **Keep optimised** sent Home to launcher, cleared the overlay and Active
  showed **1 BLOCKED / 5 RECENT**; manual Start at 44% unplugged showed
  CONSERVE 53% / 15s clamped 135. Pause 30m / Resume prompts verified from the
  notification action, Quick Settings tile (tile showed Prompts on / Prompts
  paused), Setup and Active buttons; while paused unused VLC opened freely;
  tapping the tile to pause while a Calendar prompt was open dismissed the
  overlay immediately and left Calendar focused. After turning strict off,
  Setup showed OFF · SAFE DEFAULT, QS tile showed **Strict off**, and tapping
  it only opened QuickRecharge (strict remained off). Active End restored
  brightness **220 / manual mode 0 / timeout 15000 / stay_on 0** exactly, and
  Summary showed `3m`, 44→44%, 5 recent and 1 blocked. Phone left restored:
  mock battery reset (real 45% USB charging), accessibility off/unbound,
  strict mode off, test QS tile removed, `/sdcard/ui.xml` removed, watcher
  `PowerService` running, no active session or overlay.
- **31 Dec v8.3 trial, payments-closed lockout and AdMob activation-ad phone
  verification (CI run `52863677321`, Itel A673L / Android 15, Wi-Fi adb):**
  - **Release APK** (`app-release.apk`, 53,431,340 bytes, SHA-256
    `bdb96229edfdfcea669e9318729f369f29647872b87b389c24e9d938e966c6ff`,
    v8.3/code 15) installed fresh. With a charging mock holding auto-start,
    Setup showed `LICENCE 30D TRIAL` and `WATCHER ON`; Trial & licence showed
    `TRIAL ACTIVE`, `Free for 30 days.` and `Your free 30-day trial is active
    with 30 days left. No payment account is set up yet and nothing is being
    charged.`, plus `PAYMENTS ARE NOT OPEN YET` / `Checkout is switched off
    for now. No payment account or final price is configured, so there is no
    way to charge you.` — no price and no checkout button.
  - **Release automatic activation (old v8.3 behaviour, removed in v8.4):**
    battery mock reset to real 28% unplugged; `PowerService` auto-started
    below 30% through the old missed-crossing catch-up, applied brightness
    32→15 / timeout 300000→30000 and Active showed `AUTO-STARTED AT 28%`. This
    was the bug Kevin flagged; v8.4 changes `AutoStartPolicy` to start only at
    exactly 30%. The activation-ad request path ran with the trial unlocked,
    but the owner AdMob unit returned no fill inside the 7 s window and the
    app continued on MainActivity; production AdMob serving/account
    verification remains open.
  - **Trial expiry:** with that active session running, `auto_time` was turned
    off and the phone clock set to `Sun Jan 31 02:35:29 WAT 2027` (+31 days).
    Within 7 s `PowerService` stopped, the active session ended, brightness /
    mode / timeout restored to **32 / 0 / 300000**, and the UI showed
    `LOCKED · TRIAL ENDED` / `Your 30-day free trial has ended. Payments are
    not open yet — no payment account or price is set up — so QuickRecharge is
    locked for now. Nothing was charged.` Launching with
    `--ez auto_activation_ad true` while locked kept MainActivity focused, no
    `AdActivity` opened and no ad request log appeared.
  - **Time restore:** `auto_time=1` resynchronised the phone to `Thu Dec 31
    02:36:47 WAT 2026`; the watcher restarted and auto-started at 27%
    (`AUTO-STARTED AT 27%`). Active `END POWER MODE` ended it; Summary showed
    `1m`, `from 27% to 27% · auto-started at 27%` and settings restored to
    32 / 0 / 300000.
  - **StandaloneTest APK** (`app-standaloneTest.apk`, 53,447,844 bytes,
    SHA-256 `ceca15874dbc902d295e6cb5a2d88234a4566fe2fc3567827ddf78681546feaf`):
    manual start via `TestControlReceiver.TEST_START_SESSION` at 29% started a
    session and showed no ad; End via `TEST_END_SESSION` restored 32 / 0 /
    300000. Direct activation intent `am start -n com.optimizer/.MainActivity
    --ez auto_activation_ad true` showed the dark overlay then Google's
    fullscreen `Test Ad`; tapping its close X returned to MainActivity with no
    crash or orphan overlay. After `pm clear` (clearing local suppression) and
    a normal launch at real 28% unplugged, `PowerService` auto-started and the
    foreground window was `com.optimizer/com.google.android.libraries.ads.mobile.sdk.common.AdActivity`
    showing `Test Ad`; after dismissal `TEST_STATUS` reported
    `active=true level=28 startLevel=28 elapsedMinutes=0 watcher=true`,
    brightness 15 / timeout 30000; `TEST_END_SESSION` stopped it and restored
    32 / 0 / 300000.
  - **Phone left clean:** brightness 32 manual (mode 0), timeout 15000 ms,
    `stay_on_while_plugged_in=0`, `auto_time=1`, `auto_time_zone=1`, DND off,
    accessibility off (`enabled_accessibility_services=null`), strict mode
    off, battery mock reset (real 27% discharging, AC/USB unpowered), no active
    session, `PowerService` foreground watcher running paused below 30%, release
    APK installed with the trial active, no external test files.
- **31 Dec v8.4 exact-30 below-30 waiting check (partial, CI `52883725895`
  standaloneTest APK, Itel A673L / Android 15, Wi-Fi adb):** fresh v8.4/code
  16 standaloneTest install at real **24%** live gauge (sticky broadcast 25%),
  unplugged, no charger. Watcher running; notification showed `Auto-start
  waiting for 30%` / `Battery 24% • waits for 30%`; `TEST_STATUS` reported
  `active=false level=24 startLevel=none elapsedMinutes=0 watcher=true`; no
  `AdActivity` and no `AUTO-STARTED` log over several minutes. **Blocked:**
  exact-30 positive start, charging wait, manual-End suppression/re-arm and
  boot re-test need a real charge to 30% — the phone was at 24% with no
  charger (`AC/USB/Wireless/Dock powered: false`), sysfs capacity/charge
  counter are root-read-only, and battery-mock levels are ignored because
  `BatteryReader` prefers live `BATTERY_PROPERTY_CAPACITY`. **24% session
  resolved — manual, not auto-start:** the phone went offline/asleep from
  ~03:20 to 04:11 WAT; when Wi-Fi adb returned on a new port
  (`192.168.0.149:46465`), `TEST_STATUS` showed `active=true level=18
  startLevel=24 elapsedMinutes=56 watcher=true` (brightness 15, timeout
  15000). `startLevel=24` proves the session began at **24%** — exact-30
  auto-start would have recorded 30 — so it was a manual/stray tap on the
  foregrounded app during phone use, not an auto-start. `TEST_END_SESSION`
  returned `ended level=18`; status returned `active=false level=18
  startLevel=none elapsedMinutes=0 watcher=true` and settings restored to
  brightness 32 / mode 0 / timeout 15000. **Daily tooling dry run (not
  evidence):** with `DAILY_ALLOW_LOW=1` at 18% real battery, `daily_ab.sh`
  started/stopped A9 (mode off; logger wrote 3 rows over 77 s) and B9 (mode
  auto; no active session at 18%, another below-30 wait) into
  `/tmp/opencode/daily-tooling`, then returned `normal`. Validation rejected
  both for low start/short duration as expected and exposed a bug:
  `DailyLoggerService` writes `unix_time` in milliseconds, but the report
  treated it as seconds (a 77 s log reported as 21.41 h / 73,954 s gap). The
  report now normalises values above `100_000_000_000` to seconds; synthetic
  ms and seconds 24 h CSVs both analyse as 23.9833 h, max gap 60 s, valid.
  **Cleanup done:** standaloneTest uninstalled; fresh v8.4/code 16 **release
  APK** installed (SHA-256 `bf54e380…`), `POST_NOTIFICATIONS` granted,
  launched once; no `TestControlReceiver` present; `PowerService` foreground
  watcher shows `Auto-start waiting for 30%` / `Battery 18% • waits for 30%`;
  brightness 32 / mode 0 / timeout 15000 / `stay_on 0` / `auto_time 1` /
  accessibility off / DND off; real 18% discharging unplugged, no test files,
  Home screen. Positive exact-30 start, charging wait, suppression/re-arm and
  daily-use days still need a charger charged to 100%.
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

1. **Ten-hour A/B drain:** one matched v8.2 pair is complete (29–30 Dec:
   Run B mean 160.7 mA vs Run A 277.9 mA, 42.2% lower; charge counter 155.0
   vs 281.0 mA, 44.8% lower; 69% vs 44% remaining; projected +12.6–14.5 h in
   that screen-on wake-lock scenario). It supports more than 10 extra projected
   hours **in this one scenario only** and does not prove other phones or real
   usage: one pair only, time of day differed slightly, battery-mock voltage/temp
   were frozen for the whole run, trimming was not isolated, the phone was
   PIN-locked so the session started via the standaloneTest receiver, and the
   display baseline was 220 manual vs the v8.2 15/30 caps. The earlier v8.1
   pair (28–29 Dec, +3.2–3.5 h projected) exposed the SAVER brightness gap,
   fixed and verified in v8.2; the old v8.0 policy pair (27–28 Dec) showed no
   saving and is preserved. Thresholds remain first guesses; repeat pairs,
   real-use tests and other brands are still required. The 29 Dec partial run
   at 41% was stopped and is not a result.
2. **Boot/update watcher restart on the latest build:** verified earlier on
   build `50201843523`; not re-run on the newest cloud build `0b35090c` because
   the phone has a PIN lock (do not reboot without Kevin present).
   `BootReceiver` code is unchanged.
3. **Background crash guard on `0b35090c`:** verified on builds `50317441914`
   and `50569060969`; the latest build changed only sync/selfcheck code. Not
   re-run on the newest build.
4. **Live in-app cloud device-row delete (Delete my data):** not exercised
   end-to-end on the phone; the app path exists and throwaway test data was
   cleaned with the service-role helper instead. Local Delete my data was
   verified earlier on build `50286786755`.
5. **Other brands / OEM battery managers:** Xiaomi, Oppo, Vivo, Samsung, Huawei,
   Tecno/Infinix (beyond this one Itel) are untested; per-brand steps are guides
   only.
6. **AdMob production serving and real payments:** v8.3 gives a 30-day
   free trial and then locks because `PAYMENTS_OPEN = false` (no payment
   account or price set). Phone tests on 31 Dec 2026 verified the fresh trial
   state, payments-closed paywall, trial-expiry lockout and settings restore,
   locked-state ad skip, and the automatic activation path with Google's test
   interstitial (manual starts showed no ad). The Google AdMob GMA Next-Gen
   SDK (`1.7.0`) uses the owner's app/unit IDs in release (test unit in
   debug/standaloneTest), but the release owner unit showed no production ad
   fill in the 7 s load window: **AdMob account app registration, production
   ad fill and policy compliance have not been verified live on a device**.
   The dormant direct-APK provider/backend remains live in Paystack **test
   mode** at https://quickrecharge-license.netlify.app (migration 004,
   placeholder `₦500`); the 30 Dec 2026 test-mode phone flow (purchase → unlock
   → offline relaunch → admin revoke → reinstall lock) is historical because
   checkout is now disabled in-app. **Still open before real money:** payment
   account + live key, final price/promo decision, real `refund.processed`
   delivery (test refund was queued pending), release keystore + final app id.
   No client-only licence check is uncrackable on a rooted phone.
7. **5-user unaided setup test and 20–50 user beta:** not run (no participants
   or distribution).
8. **Play Store release readiness:** no upload keystore/AAB, no Play Console
   listing/declarations, application id placeholder. Payments work only in
   Paystack test mode with placeholder ₦500; live key, final price/promo and
   real refund webhook pending. **Apple App Store:** impossible — Android-only by platform design.
9. **Earlier v7.4/historical items:** v7.4 was verified on Itel A100; Supabase
   migrations 001/002 and the 12-check security script were tested earlier
   against a project.

---

## 6. Quick start and builds

Need Node.js 18+, JDK 17, Android SDK 35 / build-tools 35.0.0, and an Android
8.0+ phone with USB debugging.

```bash
node setup.js --supabase-url https://YOUR-REF.supabase.co --supabase-key YOUR-PUBLISHABLE-KEY
```

`setup.js` checks Node, writes the Supabase URL and publishable key into
`src/config.ts`, installs JS deps, finds the JDK/SDK, writes
`android/local.properties`, builds and installs the debug APK, grants screen
control and the battery exemption, starts Metro, forwards port 8081, and
launches the app. **It does not enable Accessibility by default** because safe
mode needs none; pass `--strict-accessibility` only if you want optional strict
app blocking enabled over adb. Without a Supabase project everything still works
offline and cloud sync stays off. Run `node setup.js --help` for flags.

Manual path:

```bash
npm install
node setup.js --skip-install --skip-adb
cd android && ./gradlew installDebug
cd .. && npm start
```

### Artifacts from GitHub Actions

Workflow: `.github/workflows/android-build.yml`. The v8.4 build makes
auto-start exact-30 only and adds the daily-use A/B logger/protocol/report
tools (140 static checks, 69 Kotlin tests, 24 backend/website tests);
**CI run `52883725895` (commit `7b4b208`) is green** and produced the
standaloneTest APK (SHA-256 `6f0dbc3a…`) used for the below-30 phone check
(now uninstalled after cleanup) and the release APK (SHA-256 `bf54e380…`,
installed fresh on the phone after cleanup). Docs/tool-hardening commit
`8ca4ce9` is green in **CI run `52889091811`** (same checks); follow-up
commit `e3f1feb` fixed the report's millisecond timestamp handling and
recorded the cleanup, green in **CI run `52893368256`** (same checks + APKs;
phone-test APKs remain those from `52883725895`). Earlier green run `52863677321`
was v8.3 (30-day trial/payments-closed gate + AdMob activation ad, 136
checks + 68 Kotlin tests, release SHA-256 `bdb96229…`, standaloneTest
`ceca1587…`). It produces:

- **`optimizer-release-apk-standalone`** — embedded JS, debug-signed release
  APK. v8.3 gives a **30-day free trial from first launch**, shows the
  **“Payments are not open yet”** locked paywall after expiry (checkout
  deliberately disabled), and uses the owner AdMob interstitial on automatic
  exactly-30% activation (v8.4 exact-30 rule). CI still injects the backend URL + public signing key so an
  existing verified token can validate, and the placeholder `₦500` label is
  not shown as a live price (payments closed). Not an upload-ready Play
  artifact (debug-signed, placeholder application id).
- **`optimizer-debug-apk`** — loads JS from Metro; licence/trial DEV bypass
  for testing and Google test ad unit; debug-only cleartext allowed only for
  localhost/127.0.0.1/10.0.2.2.
- **`optimizer-standalone-test-apk`** — internal drain-test build: embedded JS
  (no Metro), test-only licence/trial bypass in `src/standaloneTest`
  resources and Google test ad unit; never distribute; used for the phone
  tests above.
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

Supabase tables: telemetry uses `profiles`, `devices`, `sessions`,
`battery_samples`, `diagnostic_logs`, plus private `source_snapshots` and
`source_files` (seven tables, RLS on all). Migration 004 adds
`license_orders` for the direct-APK licence backend only (service-role access,
RLS, no client grants, no email/card columns); it is **applied live**
(30 Dec 2026: service-role select 200, anon select 401) and the app never
reads it directly. `sessions.allowed_app_count` is constrained to
**0–500** by migration 003; one active session per device; closed sessions
immutable; completed sessions need `end_level`; diagnostic payloads with
package fields rejected; `rls_auto_enable` revoked from the public API.

Apply migrations in order in the Supabase SQL editor:

1. `supabase/migrations/001_schema.sql`
2. `supabase/migrations/002_security_hardening.sql`
3. `supabase/migrations/003_v8_unlimited_apps.sql`
4. `supabase/migrations/004_license_orders.sql` — **applied live 30 Dec 2026.**
   It adds the service-role-only `license_orders` table for the direct-APK
   licence backend; the app never reads it directly (service-role select 200,
   anon select 401).

Then enable **Authentication → Providers → Anonymous sign-ins**.

Verify live (passed **16/16** on project `anslpcqpsiuzpgyghfxc` on 22 Dec 2026):

```bash
set -a; . ~/.config/quickrecharge/supabase.env; set +a
node supabase/tests/security-checks.mjs
```

The script creates two throwaway anonymous users and runs **16 live checks**
(RLS isolation, 0–500 count bound accepting 7 and rejecting 501, session state
rules, private backups, payload smuggling, idempotent retry) and cleans up with
the service role key. Keep the service_role key off the app and out of the
repository; the app ships only the publishable/anon key.

Back up source (needs service-role key; **`v8` stored and verified 22 Dec 2026**):

```bash
set -a; . ~/.config/quickrecharge/supabase.env; set +a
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

**Current state — 1 Jan 2027 22:00 WAT (A1 attempt 6 running, unplugged, home Wi-Fi; 22:00 read-only mid-run check clean):**
Itel A673L / Android 15, package `com.optimizer`.

- Install: **v8.4/code 16 standaloneTest APK** from CI `52964500376` (commit
  `1adafa56850e`, SHA-256
  `f9d83bd9e2e725aca75ccf7b1676a71ee8a10669ef4fdd8d5df8eb18ab4ed6d5`),
  installed fresh 1 Jan 08:57 WAT; app data fresh before A1 attempt 6;
  `POST_NOTIFICATIONS` granted; `TestControlReceiver` present; old attempt 5
  files removed from phone; no active Power Mode session (arm A).
- Settings: brightness **32** manual (mode **0**), screen timeout **15000 ms**,
  `stay_on_while_plugged_in=0`, `auto_time=1`; accessibility off; DND off.
- Battery/power: real **55% unplugged, Discharging** at 21:59 WAT (no AC, USB
  or wireless power); phone Asleep at the 22:00 check. **A1 attempt 6 started
  15:03:43 WAT at 99% unplugged**; **22:00 read-only mid-run check clean:
  437 rows by 21:59:44 (438 at 22:00:44), 99→55%, elapsed 6.93 h, screen-on
  4.97 h, 0 unlocks, max gap 93 s, charge counter 4,940,000→2,745,000 µAh**,
  all plugged=0, charging=false, Discharging, active=false,
  auto_started=false; 0 charging rows, 0 active rows, 0 auto rows; brightness
  32/0/15000; meta no-wakelock no-mock. Heavy screen use (~6.4 points/h
  average) could hit ≤10% before 24 h. Target stop **2 Jan 15:08:39 WAT** by
  `qrd-daily-watch` (24 h + 5 min; ~17.1 h remaining at 22:00) or phone stop
  file/≤10% (an early stop at ≤10% can still validate). **Do not connect any
  charger or laptop USB during the run.**
- Network: phone is on home Wi-Fi `MTN_4G_11A592` (`wlan0
  192.168.0.149/24`, hotspot `空所 ` off); host `wlp1s0` is on the same Wi-Fi
  `192.168.0.140`; TCP adb `192.168.0.149:5555` online without USB at 22:00;
  `adb mdns services` shows `adb-152934558S004858 _adb._tcp
  192.168.0.149:5555`. Host watcher was unreachable 17:24–18:07 on the old
  hotspot IP during the switch; phone logger kept running clean. Watcher
  restarted 18:07:12 (MainPID 184652) and was active at 22:00 (status updated
  22:00:44; 0 UNREACHABLE entries since 18:07); `daily_watch.sh` auto-resolves
  the phone via mDNS and reconnects the active Wi-Fi profile (fallback
  `MTN_4G_11A592` UUID `c9d06709-269c-4f9b-9ed4-f22217f2062b`) if the host link
  drops. Keyguard securely locked (PIN unknown, headless adb only).
- HiOS: Battery Lab → per-app **No Restrictions** set; Phone Master
  temporarily disabled-user (`enabled=3`) until A1–B2 finish — re-enable and
  verify after daily runs.
- Host: `keep_awake.sh` (pid 2308) + `systemd-inhibit` active;
  `qrd-daily-watch` active (pid 184652, restarted 18:07:12) running
  `~/.config/quickrecharge/daily_watch.sh A1 192.168.0.149:5555`; logs in
  `~/.config/quickrecharge/daily_A1_watch.log` / status
  `daily_A1_watch_status.txt` (22:00:44: `state=running cap=55 rows=438
  logger=running stopfile=no`). It stops/pulls/validates via
  `tools/daily_ab.sh stop A1` over TCP at 24 h + 5 min, phone stop file or
  ≤10%; it never plugs in or mocks. `qrd-charge-gate` and
  `quickrecharge-drain` inactive. OpenCode reviews: 1 Jan 22:00 WAT mid-run
  check completed (read-only, clean); 2 Jan 16:00 WAT stop/validation review
  scheduled.
- Daily evidence: **0/4 valid days.** A1 attempts 1–5 are invalid and
  archived in `measurements/2026-12-31/daily_invalid/`; attempt 5
  (`attempt5_usb_plugged/`): armed deferred at 96% 11:29:41, clean start
  11:31:50, 9 clean rows 11:31:50–11:37:50 (96→95%), physical laptop USB
  connect 11:38:23, first charging row 11:38:30, 168 charging rows to 13:01:43
  stop at 95%; 177 rows, 1.4982 h, validator invalid (mid-run charging; short
  day/end cap); archived with README and excluded. Attempt 4: clean 16.58 h
  then laptop USB charging 08:15–08:47 WAT (40 charging rows, stopped at 25%,
  17.1504 h). Protocol: `measurements/2026-12-31/DAILY_USE_PROTOCOL.md`;
  dashboard `dashboard/index.html`.
- The earlier 24% manual session (31 Dec 03:15–04:11 WAT) was confirmed manual
  (`startLevel=24`, `elapsedMinutes=56`), ended via `TEST_END_SESSION`
  (`ended level=18`) with settings restored; the 18% tooling dry run
  (A9/B9) is not evidence. Historical clean state for v8.3 and earlier v8.4
  tests remains in git history and the log below.

Historical clean state after the 31 Dec 2026 v8.3 trial/activation-ad verification —
**CLEAN** (verified over Wi-Fi adb on 31 Dec 2026, Itel A673L / Android 15,
CI `52863677321` release APK `v8.3` / code 15, SHA-256 `bdb96229…`):

Brightness **32** manual (mode **0**), screen timeout **15000 ms**,
`stay_on_while_plugged_in=0`, `auto_time=1`, `auto_time_zone=1`, DND off
(`zen_mode=0`), accessibility **off** (`enabled_accessibility_services=null`),
**strict mode off (safe default)**; battery simulation reset with the real
gauge at **27%, discharging unplugged** (`AC powered: false`, `USB powered:
false`); **no active session** and `PowerService` foreground watcher running
paused after the manual End at ≤30%; no test files under
`Android/data/com.optimizer`. `com.optimizer` v8.3/code 15 **release APK**
remains installed with the 30-day trial active (started 31 Dec 2026). Time was
restored from the +31-day expiry test (`auto_time=1`, synced Thu 31 Dec 2026
02:36 WAT). No charger was connected at final check — charge the phone before
long runs.

Earlier clean state after the 29–30 Dec 2026 v8.2 drain run: brightness **32**
manual (mode **0**), timeout **15000 ms**, `stay_on_while_plugged_in=0`,
accessibility off, strict off, battery simulation reset at ~63% discharging,
drain files removed, no active session; `com.optimizer` v8.2/code 14
standaloneTest build installed at that time (replaced by the v8.3 release
install above). Earlier clean state after the 28–29 Dec 2026 v8.1 run was brightness 32,
timeout 15000, strict off, accessibility off/unbound, real gauge 53%
discharging; that build was replaced by the v8.2 install above. Earlier clean
state after the 23 Dec 2026 safe-mode verification was brightness 220, timeout
15000, strict off, accessibility off/unbound, real battery 45% USB charging.
Earlier 22 Dec phone baseline (brightness 59, auto mode, timeout 15000) is
historical; phone battery/charger test settings (`svc power stayon usb`,
airplane-mode toggling for T8) were undone.

---

## 9. Trial, payment model and why the release is locked

Direction: **one-time paid app, no user accounts** once payments open. **Current
v8.3 behaviour (31 Dec 2026):** every fresh install gets a **30-day free trial** that starts on first launch and is stored on-device
(`trial_started_at`, preserved by Delete my data). `TrialPolicy` rounds the
remaining days up, capped 1–30. While the trial is active the app behaves as
unlocked; debug and standaloneTest builds bypass the gate for testing.

**Payments are deliberately closed for now.** No payment account, live key or
final price has been chosen, so `LicenseManager.PAYMENTS_OPEN = false`. The
paywall shows **“Payments are not open yet”** and the Buy/Restore actions
short-circuit with that honest message — no checkout URL is opened and no
backend request is sent. When the 30-day trial ends, the app locks to the
paywall, the 30% watcher stops and any active session is ended with the user's
brightness/timeout restored. No charge is ever made.

The dormant direct-APK backend and device-bound entitlement code remain in
the project for when Kevin deliberately opens payments:

- `PaywallScreen.tsx` gated by `LicenseManager.isUnlocked`; when payments are
  opened it would explain the direct-APK model and offer checkout, Restore
  purchase and Refresh licence.
- `LicenseManager` with async `LicenseProvider` callbacks and
  `UnavailableLicenseProvider` (`not_connected`) as the default when a build
  has no licence backend configured.
- `DirectApkLicenseProvider` + `LicenseCrypto`: an EC P-256 key pair in
  `AndroidKeyStore` (private key never leaves the phone), checkout URL from the
  backend, a short-lived signed challenge to prove the device key, and offline
  verification of the backend's EC P-256 entitlement token against the
  embedded signing public key and the current install's key fingerprint.
  Reinstalling destroys the Keystore key, so an old token no longer matches and
  a fresh download needs its own licence.
- Backend (`backend/`): `node:http` server, Paystack hosted checkout adapter,
  HMAC-SHA512 webhook verification over the raw body, amount/currency match,
  idempotent paid marking, challenge TTL, device signature verification,
  admin/refund revocation and a service-role Supabase order store. **16
  `node:test` tests pass locally** (`npm run test:license`), including 3 tests
  for the Netlify Functions adapter and landing status page. **Live on
  Netlify at https://quickrecharge-license.netlify.app** (deploy
  `6b3584c3d280d196a07ca4f9`) with the EC P-256 signing key configured,
  migration 004 applied, Paystack **test** key and `/health` reporting
  `providerConfigured: true`, `storeReady: true`, `productId`,
  `priceLabel: "₦500"` (a placeholder only — not live pricing).
- `supabase/migrations/004_license_orders.sql`: service-role-only
  `license_orders` table (RLS, no client grants, no email/card columns).
  **Applied live 30 Dec 2026** (service-role select 200, anon select 401).
- Netlify deployment (`netlify/`): legacy Functions adapter wrapping the same
  licence handler, `_redirects` for `/health`, `/v1/*` and `/checkout/*`, and
  a dark status page that loads `/health`.
- Paystack webhook endpoint `WHK_20259d1d` points at
  `https://quickrecharge-license.netlify.app/v1/webhook/paystack` (the
  dashboard value had a trailing `)` that caused 404s; fixed via API 30 Dec)
  and subscribes to 16 events including `charge.success` and
  `refund.processed`. Refund parser accepts `data.transaction.reference`,
  `data.transaction_reference`, `data.reference` and nested `data.data`
  references.
- Historical phone test (30 Dec 2026, release APK CI `52718344448`, before
  checkout was disabled): fresh install locked → hosted Paystack **test**
  checkout → signed webhook paid → Restore purchase unlocked → offline relaunch
  stayed unlocked → backend admin revoke → Refresh licence locked →
  uninstall/reinstall stayed locked with a new key.

To open payments later (real money):

- Choose the payment account / provider credentials and whether to keep
  Paystack; replace the test secret key with a live key, run a live
  verification and confirm the live webhook URL and `refund.processed`
  subscription.
- Decide final price and any first-month promo; update backend
  `PRICE_AMOUNT`/`PRICE_LABEL` and the release price label. Only then flip
  `PAYMENTS_OPEN` to `true` (with updated tests/copy/PRIVACY) so the paywall
  offers checkout again.
- Observe a real Paystack `refund.processed` delivery mark an order `revoked`
  and have the app's Refresh licence lock; a test refund was queued but stayed
  `pending`, so admin revoke was used for the phone lock test.
- Replace the debug release keystore and placeholder `com.optimizer` id before
  distribution; keep the public signing key only in the app build.
- Never put the service-role key, Paystack secret key, signing private key,
  admin token or Supabase PAT in the app, repo or chat. Rotate the Paystack
  test key and Supabase PAT that were pasted into chat earlier.

A rooted phone can still patch its own client checks; the backend only issues
tokens to the device key that paid.

---

## 10. Website and store launch

**Live pre-launch preview (25 Dec 2026):**
**https://quickreecharge.com** (`www.quickreecharge.com` redirects to the apex;
the old https://quickrecharge-app.netlify.app still serves the same deploy) —
marketing site source in `website/` (landing, `privacy.html` mirroring
`PRIVACY.md` with website-service disclosures, `terms.html`, `config.js` with
empty `playStoreUrl` / `supportEmail`, real Setup and strict prompt WebP
screenshots from the Itel A673L with generic `10:30` / `30%` status bars
(no Wi-Fi icon; cache-busted with `?v=20261226`),
self-hosted Inter with OFL licence, `_headers` strict CSP with same-origin
connect/form, `_redirects`, `robots.txt` Disallow, regenerated 1200×630
`assets/og.png`) plus the single-file function
`website-functions/support-chat.js`. Customer service is live on every page:
floating launcher, AI chat via `POST /api/support-chat`, quick answers, local
FAQ fallback, and **Message a human** through Netlify Forms
`quickreecharge-support` (form + email notification hook configured; a test
submission was stored then deleted, inbox delivery not manually confirmed).
The function uses Netlify AI Gateway env vars when present; because the free
plan currently blocks production deploys on a credit notice, it automatically
uses the keyless public Kilo AI Gateway -> Upstage Solar Mini route
(`upstage/solar-mini-4-5-free`), with no API key in the repo/browser. It is
deployed to the dedicated Netlify site `quickrecharge-app` (not the licence
backend) with `python3 tools/deploy-website.py` (token from
`NETLIFY_AUTH_TOKEN`, `~/.config/quickrecharge/netlify_token.txt` or
`/tmp/opencode/netlify_token.txt`, never printed; draft deploy + restore;
latest/restored deploy `6b2f03bffc97421ab70bb656`, 26 Dec 2026). The
custom domain `quickreecharge.com` (bought on Spaceship, 24 Dec 2026) is
attached to that site with `www.quickreecharge.com` as an alias; DNS is managed
at Spaceship (`A @ 75.2.60.5`, `CNAME www quickrecharge-app.netlify.app`,
TTL 3600; API key with `dnsrecords:read`/`dnsrecords:write` stored at
`~/.config/quickrecharge/spaceship.env`, mode 600, never printed) and Netlify
holds a Let's Encrypt certificate for both names (valid to 25 Mar 2027).
Canonical, Open Graph and Twitter URLs point to `https://quickreecharge.com/`.
The website is **unchanged from the owner's version** (deploy
`6b2f03bffc97421ab70bb656`, 26 Dec 2026; headline "Make your battery last
10 hours longer."). All unrequested 29 Dec website edits were reverted from the
repo and the live site was restored to that deploy. Live checks run with
`python3 tools/verify-website-live.py --check-chat` (pages, headers, canonical
URLs, asset hashes, www/HTTP redirects, chat validation and a real AI reply —
last passed on the owner's version 25–26 Dec 2026). Still open: public support
email, `PLAY_STORE_URL`, more screenshots, inbox confirmation of the email hook,
and confirming Android 8.0+ copy vs `minSdkVersion = 24`.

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
- Customer-service design: AI chat function, human form and email hook,
  privacy/terms disclosures and abuse limits.
- Technical shape: static HTML/CSS/JS plus one Netlify Function and Netlify
  Forms, single `PLAY_STORE_URL`, no tracking pixels, no web app/login.

**Uploading to stores today is not possible as a sellable app:**

- **Apple App Store:** there is no iOS app and iOS cannot support this app's
  core cross-app prompt mechanism.
- **Google Play:** needs a Play Console developer account, a real release
  keystore and AAB, a unique final application id (current `com.optimizer` is a
  placeholder), a live Paystack key + final price/promo (test mode now works on
  direct APKs), hosted privacy policy/support contact, store assets and
  the Accessibility declaration; new personal Play accounts also have Google's
  closed-testing requirement to satisfy. See `WEBSITE.md` §5 for the full list.

---

## 11. Tests and checks

```bash
npm run typecheck      # TypeScript, no emit
npm run check          # 140 static consistency checks (selfcheck.mjs)
npm run test:license   # 24 tests: 16 licence backend + 8 website support-chat/Netlify (node:test)
npm run test-plan      # rebuild optimizer-test-plan.xlsx (Python stdlib only)
npm run preview        # interactive v8 preview at http://localhost:8080

cd android && ./gradlew testDebugUnitTest   # 69 Kotlin JVM tests (JDK 17)
```

### Virtual-device compatibility test

There is a virtual Android smoke test for standard-API compatibility without
owning every phone:

- **Workflow:** `.github/workflows/android-emulator-smoke.yml` (manual
  `workflow_dispatch`) builds the standalone test APK and runs it on AOSP
  emulators for **API 24, 30 and 35** (Android 8.0, 11 and 15).
- **Script:** `tools/emulator-smoke.sh` installs the APK, enables the optional
  accessibility service through adb, launches QuickRecharge, checks the blocker
  service binds and the process is alive, triggers a background crash while
  Settings is in front and fails if `CrashActivity` opens, then reopens the app.
  The smoke script exercises the old explicit accessibility bind; safe-mode
  no-accessibility start is a separate phone check.
- **What it proves:** install, launch, API-level compatibility, accessibility
  binding and the background-crash guard on standard Android images.
- **What it cannot prove:** OEM battery managers (Xiaomi/MIUI, Samsung One UI,
  Oppo/ColorOS, Vivo/Funtouch, Huawei/HarmonyOS) can still freeze background
  services or block boot starts. Those need real-device cloud testing
  (Firebase Test Lab, BrowserStack or LambdaTest) or physical phones. The app
  keeps the per-brand Keep alive guide, battery-exemption prompt, foreground
  `specialUse` service, boot receiver and Restart watcher for those cases.

Kotlin tests: 17 `PowerPolicyTest` (levels, clamps, effective brightness/timeout,
v8.2 low-brightness caps) + 13 `AutoStartPolicyTest` (exact 30% threshold,
never starts below 30, waits below 30 then starts at 30, charging wait,
suppression/re-arm, recent window) + 7 `BatteryChargingTest` (sticky
charger/status semantics, live capacity precedence) + 6 `SessionClockTest`
(unplugged time accrues, charging intervals skipped, transitions, clock
rollback) + 5 `PromptGateTest` (new foreground accepted, same-package repeat
ignored, blank/whitespace ignored) + 6 `LicenseCryptoTest` (signed token
verifies, device fingerprint/product/server-key mismatch rejected, tampering
rejected, base64 padding/URL-safe, SHA-256 fingerprint) + 7
`StrictModePolicyTest` (safe default never governs, inactive never governs,
active strict governs when not paused, pause suppresses until expiry, expiry
resumes, default 30 min, <=0 resumes, 24 h cap) + 5 `TrialPolicyTest` (30-day
trial active/expired boundaries, remaining days rounding/cap, missing start
fallback) + 3 `AdsPolicyTest` (release AdMob unit, Google test unit for
debug/standaloneTest, distinct units + app ID) = **69 Kotlin tests** (v8.4;
69 passed / 0 failed / 0 ignored in CI `52883725895`, earlier 68 in
`52863677321`, 60 in `52511740081`, 58 in `52381992685`, 55 in
`51329904420`).

`optimizer-test-plan.xlsx` has six sheets (Read me, Setup, Test plan with ten
on-phone tests, Drain log, Troubleshooting, Cloud + security with 16 live
checks). Test results on the Itel A673L:

| Test | Result | Evidence / why blocked |
|---|---|---|
| T1 Safe default and optional strict prompt | **Pass (23 Dec safe-mode build phone-verified)** | 23 Dec 2026 on Itel A673L / Android 15, CI `51329904420` standaloneTest APK: with accessibility off Setup 3/3 ON + Safe mode is ready, strict OFF · SAFE DEFAULT, 31% no start, exact 30% auto-started (`AUTO-STARTED AT 30%`, brightness 220→135, timeout 15000), unused Calculator opened freely; strict warning dialog + TURN ON opened Android accessibility settings; bound BlockerService and launched unused Calculator → Allow opened + recorded recent (reopened free); unused Notebook → Keep optimised sent Home and Active showed 1 BLOCKED / 5 RECENT; pause/resume verified via notification, Quick Settings tile, Setup and Active (paused VLC opened freely; tile while Calendar prompt open dismissed overlay and left Calendar focused); after strict off tile showed Strict off and tapping only opened QuickRecharge; Battery Saver OFF state + settings launch verified; manual 44% session clamped 220→135 and End restored 220 / manual mode 0 / 15000 / stay_on 0 (Summary 3m, 44→44, 5 recent, 1 blocked). Tile/pause broadcast dismissal verified; strict-off while prompt open shares the same broadcast (Setup not reachable during active session). Earlier prompt Allow/Keep/Home/screen-off/reconnect lifecycle passed on builds `50317441914`/`0b35090c` |
| T2 No six-app cap | **Pass** | Live 22 Dec: 7 apps opened before start, Active showed `7 RECENT APPS`, cloud session had `allowed_app_count: 7`, reopening all 7 prompted none; unused VLC Allow and Shazam Keep verified; database accepts 0–500, rejects 501 (16/16 security checks) |
| T3 Calls, messages and essentials | **Pass** | Settings/Home/system prompts stay usable; essentials list unchanged |
| T4 Auto-start at 30% | **Partial — v8.4 exact-30 rule needs positive phone re-test on charger** | Historical exact-30, tag, charging wait and boot verified on builds `50201843523` / `50272935406`, but the old `level <= 30` catch-up (still in v8.3) auto-started at 28% and 27% (observed 31 Dec 2026); v8.4 removes it (13 `AutoStartPolicyTest` tests: never starts at 29/28/27/0; waits below 30 then starts at 30). Fresh v8.4 install at real 24% showed `Auto-start waiting for 30%` / `TEST_STATUS active=false level=24 watcher=true` with no auto-start; the later 24% session was confirmed manual (`TEST_STATUS startLevel=24 elapsedMinutes=56`), ended cleanly (`ended level=18`) and settings restored to 32/0/15000. Clean release install at real 18% shows `Auto-start waiting for 30%` / `Battery 18% • waits for 30%` (no auto-start); B9 daily tooling check at 18% also recorded no active session. Positive exact 30% start, charging wait and manual-End suppression/re-arm on v8.4 are blocked because the phone is at 18% with no charger and mock levels do not override live capacity |
| T5 Manual End below 30% | **Pass (historical builds; v8.4 re-test pending charger)** | Suppression, no restart, re-arm above 30, manual Start while suppressed verified on earlier builds; v8.4 changes only the below-30 wait branch (suppression still clears only above 30; 13 unit tests). Phone has no charger at 18% for a v8.4 re-test |
| T6 Screen control and policy | **Pass** | Clamped live values, restore, force-stop recovery verified; notification End action verified on build `50286786755` |
| T7 Trial, payments-closed lockout and activation ad | **Pass (v8.3 phone-verified; production AdMob fill open)** | 31 Dec 2026, Itel A673L / Android 15, CI `52863677321`: release APK fresh install showed `LICENCE 30D TRIAL`, `WATCHER ON`, `TRIAL ACTIVE` / 30 days left, `PAYMENTS ARE NOT OPEN YET` with no price or checkout; automatic activation at 28% (missed crossing) showed `AUTO-STARTED AT 28%`, brightness 32→15, timeout 300000→30000; clock +31 days (auto_time off) stopped `PowerService`, ended the active session, restored 32 / 0 / 300000 and showed `LOCKED · TRIAL ENDED` / “Payments are not open yet … Nothing was charged.”; `--ez auto_activation_ad true` while locked stayed on MainActivity with no `AdActivity`/ad log. After restoring `auto_time=1` (time synced back), watcher restarted and auto-started at 27%; manual UI End Summary showed 1m, 27→27%, auto-started at 27%, settings restored 32 / 0 / 300000. standaloneTest APK: manual `TestControlReceiver` start showed no ad; direct activation extra and real service auto-start at 28% (clean `pm clear`) both opened Google's fullscreen `Test Ad` first (`AdActivity`), closing returned to MainActivity with no crash/orphan overlay, `TEST_STATUS` active=true level=28 startLevel=28, settings 15/30000 restored to 32/0/300000 by `TEST_END_SESSION`. **Not observed:** release owner-unit production ad fill within 7 s (AdMob serving/account verification remains open). Historical 30 Dec test-mode Paystack flow (purchase → unlock → offline relaunch → admin revoke → reinstall lock) remains recorded in §9/ROADMAP; in-app checkout is now disabled |
| T8 Diagnostics, cloud and privacy | **Pass** (cloud delete not separately exercised) | Live 22 Dec: diagnostics payload keys only `at,count,event,schema` (no package/app/screen strings); 7 battery samples and diagnostics uploaded; offline SEND LOG queued 1 item (38 rows, `sync_offline`) and drained after going online (`sync_flushed`, cloud logs 24 → 38 unique rows, no duplicates); new build `0b35090c` uploaded session + 7 samples + 24 diagnostics with no `sync_rejected`; background crash guard verified on builds `50317441914`/`50569060969`; on-device Delete my data path verified earlier on `50286786755`; live in-app cloud device-row delete not exercised |
| T9 Ten-hour drain comparison | **Partial pass — one v8.2 pair** | 29–30 Dec 2026 matched 10-hour pair on Itel A673L / Android 15 (same 10 s logger, 100% start, 0 charging/positive-current/counter-rise rows): Run A reused 27 Dec baseline 3,597 rows / 600.07 min / 100→44% / brightness 220 / mean −277.9 mA / counter 281.0 mA endpoint; Run B v8.2 3,596 rows / 600.05 min / 100→69% / brightness 15 or 30 / mean −160.7 mA / counter 155.0 mA endpoint; 42.2% less mean current, 44.8% less charge-counter drain, regression 167.2 vs 288.7 mA; projections 31.11 vs 17.99 h (+13.12 h), 32.26 vs 17.80 h (+14.47 h), 29.91 vs 17.32 h (+12.59 h). One pair only, time of day differed, mock froze voltage/temp all run, screen-on wake-lock scenario, trimming not isolated, PIN-locked start via receiver — more than 10 projected extra hours **in this scenario only, not a general guarantee**; repeat pairs/real-use/multi-brand pending. Full write-up `measurements/2026-12-29/README.md` (§3) |
| T10 Realistic daily-use A/B (v8.4) | **Not started — tools ready and dry-run checked, blocked by charger** | Protocol `measurements/2026-12-31/DAILY_USE_PROTOCOL.md`, standaloneTest `DailyLoggerService`, `tools/daily_ab.sh`, `tools/daily_use_report.py` (CI `52883725895`). Target A1→B1→A2→B2, 2 valid days/arm, normal settings, no wake lock/mock/forced charging, no mid-day charging, arm B auto-start exactly 30% (`start_level=30`). Short tooling-only dry run at 18% with `DAILY_ALLOW_LOW=1` (labels A9/B9, `/tmp/opencode/daily-tooling`, **not evidence**) exercised start/stop/pull/validate, confirmed no auto-start at 18% (B9), and exposed/fixed a millisecond-timestamp bug in the report (unix_time ms normalised to seconds; synthetic ms and seconds 24 h CSVs both validate at 23.9833 h, max gap 60 s). Zero valid days run: clean release phone at 18%, no charger. No daily-use claim until at least 2 valid days per arm and usage measures are reported |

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
  config.ts               Live Supabase URL + publishable key, 30% / 30m / 600m constants
android/                  Kotlin + Gradle project (com.optimizer)
  .../OptimizerModule.kt  Native module: status, sessions, licence, diagnostics,
                          crashes, deleteMyData, restartWatcher, settings intents
  .../Store.kt            SharedPreferences state (recent-use map, session, snapshot,
                          samples, watcher tick/paused, crash opt-in, entitlement)
  .../Diag.kt             Event log (200 cap) + local crash ring (5 cap) + opt-in
  .../blocker/            Accessibility service, unused-app prompt, PromptGate, app catalog
  .../power/              PowerPolicy, AutoStartPolicy (v8.4 exact-30 only), SessionClock,
                          BatteryCharging, BatteryReader, PowerController, PowerService,
                          AutoStartController, BootReceiver
  src/standaloneTest/     Test-only DailyLoggerService, TestControlReceiver, manifest
                          additions (licence bypass, daily-use logger, test controls)
  .../license/            LicenseProvider, LicenseManager gate, TrialPolicy (30-day
                          trial), LicenseCrypto, DirectApkLicenseProvider
  .../ads/                AdsPolicy (AdMob IDs/test unit), AdsController (GMA
                          Next-Gen SDK, lazy init, interstitial load)
backend/                  Direct-APK licence backend (Paystack + Supabase store),
                          key generator, 16 licence tests + 8 website
                          support-chat/Netlify adapter tests (node:test), README
netlify/                  Licence backend Netlify Functions adapter + status page
                          (live at quickrecharge-license.netlify.app)
website-functions/        Netlify Function for website customer-service AI chat
supabase/
  migrations/             001_schema.sql, 002_security_hardening.sql,
                          003_v8_unlimited_apps.sql, 004_license_orders.sql
  tests/security-checks.mjs   16 live cloud/security checks
test-plan/                xlsx builder (Python stdlib)
preview/                  Offline interactive v8 UI preview
website/                  Public marketing site + customer-service widget
                          (live preview: https://quickreecharge.com)
tools/                    selfcheck.mjs (140 checks), daily_ab.sh, daily_use_report.py,
                          backup-source.mjs, emulator-smoke.sh, drain-dashboard.py,
                          deploy-website.py, verify-website-live.py
.github/workflows/        android-build.yml, android-emulator-smoke.yml
measurements/2026-12-18/  Raw drain logs and analysis scripts from the 18 Dec short runs
measurements/2026-12-22/  22–23 Dec 60-min matched-length pilot raw logs + README
measurements/2026-12-27/  First valid 10-hour A/B under old v8.0 policy (no saving; preserved)
measurements/2026-12-28/  v8.1 matched Run B raw log + README (14.9% less current draw)
measurements/2026-12-29/  v8.2 matched Run B raw log + README (42.2% less current draw; aborted_partial_41pct/ not a result)
measurements/2026-12-31/  Realistic daily-use A/B protocol (v8.4); no days yet
screenshots/              Real app screenshots captured on Itel A673L
WEBSITE.md                Marketing website blueprint, copy deck, store listing
PRIVACY.md                Privacy policy mirrored in-app
ROADMAP.md                Staged plan and exit criteria
setup.js                  One-command project + phone setup
```

---

## 13. Next actions (in order)

0. **Exact-30 auto-start fix (v8.4) and realistic daily-use A/B are the top priority.** v8.4 removes the below-30 catch-up: `AutoStartPolicy` starts only at exactly 30% unplugged, 13 `AutoStartPolicyTest` tests cover 29/28/27/0 waiting and starting at 30, and CI `52883725895` is green (140 static checks, 69 Kotlin tests, 24 backend/website tests). Fresh v8.4 standaloneTest at real 24% waited (`Auto-start waiting for 30%`, `active=false watcher=true`) with no auto-start; the 24% session that later appeared during phone use was confirmed **manual** (`startLevel=24`), ended, and settings restored. The phone is now cleaned up and running the v8.4 **release APK** fresh at real 18%, unplugged, watcher waiting (`Battery 18% • waits for 30%`), no active session. The daily-use logger/protocol/report tools are ready and passed a short tooling-only dry run at 18% (A9/B9, not evidence), which found and fixed the report's millisecond timestamp handling. **Still no valid daily-use day has run:** the phone is at 18% with **no charger connected**. Plug in a wall charger, charge to 100%, reinstall the v8.4 standaloneTest APK, confirm the exact-30 positive start / charging-wait / manual-End re-arm, then run **A1 → B1 → A2 → B2** (minimum 2 valid days per arm; normal settings, no charger mid-day, no wake lock/mock). Do not claim general 10-hour runtime or daily-use proof before the days exist; report usage-normalized results (screen-on hours, unlocks, discharge hours, charging) with limits.
1. **One matched 10-hour v8.2 pair is complete (29–30 Dec 2026):** validated
   3,596-row Run B (100→69%) vs reused 27 Dec Run A baseline (100→44%) on Itel
   A673L / Android 15. Mean current **160.7 vs 277.9 mA (42.2% lower)**,
   charge counter **155.0 vs 281.0 mA (44.8% lower)**, regression **167.2 vs
   288.7 mA (42.1% lower)**, projected **+12.6–14.5 h** in this screen-on
   wake-lock scenario. **Supports more than 10 extra projected hours only in
   this scenario; not a general guarantee.** Raw logs and limits in
   `measurements/2026-12-29/README.md`; earlier v8.1 pair in
   `measurements/2026-12-28/`; old-policy pair preserved in
   `measurements/2026-12-27/`. The v8.1 SAVER brightness gap is fixed and
   verified in v8.2 (brightness 30→15 within ~60 s of crossing 80%);
   orchestrator/dashboard hardened after the 30 Dec adb-outage incident.
   Repeat the matched pair (ideally same time of day), then real-use /
   multi-brand tests, and tune thresholds from data. Do not claim a general
   10-hour guarantee from one screen-on pair.
2. **Stage 1 remains closed (22 Dec 2026):** live Supabase migrations 001–003,
   16/16 security checks, T2/T8 live passed, and `v8` source snapshot stored
   and fingerprint-verified (latest `v8j` v8.4 snapshot, 149 files, stored and
   SHA-256 verified 31 Dec 2026; earlier `v8i`, 149 files). Remaining
   trust gap: exercise the in-app Delete my data cloud row live when
   convenient. Never paste the service-role key or access token into chat.
3. **Stage 5 payments / trial / ads (v8.3, 31 Dec 2026):** in-app checkout is
   deliberately **closed** (`PAYMENTS_OPEN = false`) while a 30-day free trial
   runs from first launch and then locks; the paywall says “Payments are not
   open yet”. The direct-APK backend remains live in Paystack **test mode**
   (placeholder `₦500`, not pricing). **v8.3 phone verification completed 31
   Dec 2026 on the Itel A673L (CI `52863677321`):** fresh 30-day trial state,
   payments-closed paywall (no price/checkout), old v8.3 catch-up auto-start
   at 28% with settings applied (fixed in v8.4 exact-30), clock +31 days expiry
   stopping the watcher, ending the session and restoring 32 / 0 / 300000,
   locked-state ad skip, time-restored watcher resume at 27% and exact End
   restore. standaloneTest verified manual start no-ad, direct activation
   extra and real clean-state auto-start at 28% showing Google's fullscreen
   `Test Ad` first; release owner-unit activation was requested but no
   production ad filled within 7 s. **Still open:** confirm AdMob account/app
   registration, production serving/fill and policy compliance in the AdMob
   console before publishing. When Kevin chooses a payment account, live key
   and final price/promo, open payments deliberately (`PAYMENTS_OPEN`, backend
   env, release label), verify a live payment and a real `refund.processed`
   event, and replace the debug release keystore + placeholder application id.
   The website privacy page still has pre-AdMob copy and must not be edited
   without the owner's approval.
4. **Play Store preparation:** final app name + icon, unique application id,
   release keystore + AAB workflow, privacy policy URL, store listing assets,
   Accessibility declaration/demo video, Data safety and content rating; check
   closed-testing requirements. The website pre-launch preview is live at
   https://quickreecharge.com (`website/`) with customer service live (AI chat
   + human form/email hook) and remains **unchanged at the owner's version**
   (deploy `6b2f03bffc97421ab70bb656`; do not touch website files without
   explicit owner approval). Keep `PLAY_STORE_URL` empty until the listing is
   live, then set it plus a public support email. Confirm the form-notification
   email is arriving in the owner inbox.
5. **More phones and beta:** test at least two more brands, then 20–50 beta
   users; watch second-session rate, 7-day retention, measured drain gain and
   crash-free sessions.
6. **No Apple App Store:** Android only; never promise an iOS release.
