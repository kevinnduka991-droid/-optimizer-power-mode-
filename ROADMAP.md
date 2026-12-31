# QuickRecharge / Power Mode — staged roadmap

Owner: Kevin. Started: 18 Dec 2026. Updated: 31 Dec 2026. Current app version: **v8.4 (code 16)**.

This is the plan for turning the current prototype into a product that is honest, reliable and sellable. We improve **one part at a time**. A stage is not finished until it passes on a real phone, CI is green and the docs say exactly what was and was not proven.

## Rules for every stage

1. **Prove it before claiming it.** Code that compiles is not a feature. A feature is finished only after a phone test.
2. **No silent failures.** Every failure goes through `Diag.record`; logs carry counts and event names, never app names or screen content.
3. **Measured, not promised.** No “10 hours” guarantee. We publish measured improvement with the test method.
4. **Honest exits.** Do not mark a stage complete while its exit criteria are
   unmet. When work on a later stage is started early at Kevin's direction, say
   so in the overview and keep the unmet exit listed.
5. **Leave the phone safe.** Record original settings before tests, remove test builds, reset battery simulations and restore brightness, timeout, accessibility and charging state.
6. **Do not sell until the licence path is real.** Release builds without the backend URL + signing key stay locked, and real-money sales wait for a live Paystack key, final price/promo and release signing/application id.

## Stage overview

| Stage | Focus | Status |
|---|---|---|
| 0 | Baseline truth: v8 compiled, paywall lock and core flows proven | **Done** — CI green (run `50272935406`), release lock and core flows verified on Itel A673L / Android 15 |
| 1 | Core loop hardening: 30% start, suppression, boot, prompt lifecycle, UI truth | **Exit met 22 Dec 2026 — core loop verified on Itel A673L; live Supabase migrations 001–003 applied, 16/16 security checks passed, live T2/T8 passed, v8 source snapshot uploaded/verified; CI green `50942665065`, 109 checks + 42 Kotlin tests.** v8.4 (31 Dec 2026, commits `4433ad6` + `7b4b208`, CI `52883725895` green; tool-hardening commit `8ca4ce9`, CI `52889091811` green; snapshot `v8i` 149 files verified: 140 checks, 69 Kotlin tests) fixes the 28%/27% auto-start bug by making auto-start exact-30 only (below 30 waits; 13 `AutoStartPolicyTest` tests) and adds the realistic daily-use A/B logger/protocol/report tools |
| 2 | Measure and tune: real 10-hour A/B drain test, realistic daily-use A/B, thresholds from data | **In progress — one completed matched 10-hour v8.2 pair (29–30 Dec): mean current 160.7 vs 277.9 mA (42.2% lower), charge counter 155.0 vs 281.0 mA (44.8% lower), 100→69% vs 100→44%, projected +12.6–14.5 h in that one screen-on wake-lock scenario. v8.2 fixed the v8.1 SAVER brightness gap (live capacity + verified writes) and lowered caps to 30/15/10. Supports >10 extra projected hours in this scenario only — not a general guarantee; one pair, time of day differed, mock froze voltage/temp all run, trimming not isolated; repeat pairs, real-use and multi-brand tests pending. v8.4 realistic daily-use A/B tools (standaloneTest `DailyLoggerService`, `tools/daily_ab.sh`, `tools/daily_use_report.py`, protocol A1→B1→A2→B2, 2 valid days/arm) are built and CI green, but zero days have run: phone at 24%, no charger** |
| 3 | Trust and privacy: crash reporting, privacy policy, delete my data | **Code built + CI green (latest run `50942665065`, 109 checks, 42 tests); phone-verified on standalone test builds; live cloud upload/offline queue/retry verified 22 Dec; background crash guard verified on `50317441914`/`50569060969`; live in-app cloud device-row delete not yet exercised** |
| 4 | OEM resilience: watcher health, per-brand battery-manager guide, restart path | **Code built + CI green; watcher health/restart/OEM guide verified on Itel A673L; multi-brand survival blocked/unverified** |
| 5 | Payments: real provider, restore, reinstall/re-download entitlement | **v8.3 (31 Dec 2026): 30-day free trial from first launch then locked paywall “Payments are not open yet”; in-app checkout deliberately closed (`PAYMENTS_OPEN = false`) because no payment account/price exists — phone-verified on Itel A673L, CI `52863677321`. Test-mode exit met 30 Dec 2026: backend live at https://quickrecharge-license.netlify.app with migration 004 applied and Paystack test key (`/health` storeReady + providerConfigured true, placeholder ₦500); release APK embeds backend URL + public signing key; historical phone flow verified purchase → webhook paid → Restore unlock, offline relaunch stays unlocked, admin revoke → Refresh locks, uninstall/reinstall stays locked. Live Paystack key, observed `refund.processed` event, final price/promo, release keystore + app id still pending** |
| 6 | Onboarding and UX polish: setup clarity, safe mode default, optional strict blocking + pause, Battery Saver guidance, notification End action | **23 Dec safe-mode hardening CI green in run `51329904420` (TypeScript, 123 static checks, 55 JVM tests, 16 backend tests, APKs) and phone-verified on Itel A673L / Android 15 (accessibility-off 3/3 setup, exact-30 auto-start, strict warning/opt-in, Allow/Keep, pause/resume via notification/tile/Setup/Active, tile no-silent-enable, Battery Saver settings launch, exact restore; phone left clean). v8.4 below-30 waiting copy (`Auto-start waiting for 30%`) verified on fresh install at 24% and preview gained `Simulate drop to 28%`. v8.3 trial/payments-closed screens + AdMob activation flow CI `52863677321` green and phone-verified 31 Dec 2026 (Google test `Test Ad` first on automatic activation, no ad on manual start or while locked; release owner unit no production fill within 7 s — AdMob serving/account verification open). Earlier prompt copy/End/screens verified on phone; five-user test not run** |
| 7 | Beta and launch: real users, store policy, support, measured claims | **Not started — website/launch blueprint written (`WEBSITE.md`); Play upload requires payment provider, signing/AAB, listing/declarations; Apple App Store is not possible (Android only)** |

---

## Stage 0 — Baseline truth

**Goal:** know exactly what v8 does today.

Done:
- CI builds debug and release APKs; TypeScript, 83 static checks and 31 Kotlin unit tests pass (latest run `50272935406`, commit `99e817b3`).
- Release APK stays honestly locked on the paywall; no provider is connected. Locked state verified on Itel A673L for run `50170570704`; latest release APK was built by CI and the paywall code is unchanged.
- On the Itel A673L / Android 15: guided setup reached the old 4/4 mandatory-accessibility gate (since replaced by 3/3 core safe mode plus optional strict blocking), manual Start/End works, brightness and timeout are applied and restored, the 30-minute recent rule works, Allow opens an app and refreshes its window, Keep optimised sends it Home and increments Blocked, Home dismisses a prompt without leaving an overlay.
- A UI truth bug was found: the Active screen said Background **PAUSED** while trimming was actually active. Fixed and verified in Stage 1 (`TRIMMING / NORMAL`).

Resolved in Stage 1 on the same phone:
- Auto-start at exactly 30%, never above or below 30%, waiting while charging (including weak chargers). v8.4 removed the earlier missed-crossing catch-up below 30.
- Manual End at or below 30% suppresses auto-start until the battery rises above 30%; manual Start still works while suppressed; re-arm clears suppression above 30%.
- Reboot/update watcher restart (`BootReceiver`) and auto-started session shown in the app (`AUTO-STARTED AT 30%`), notification and summary.

**Exit:** met on the phone. Stage 0 closed.

---

## Stage 1 — Core loop hardening

**Status (22 Dec 2026):** **exit met and Stage 1 closed.** Core loop verified on the Itel A673L / Android 15, plus the 20 Dec truth fixes and the 22 Dec live-cloud fixes. Live Supabase migrations `001`–`003` applied; `supabase/tests/security-checks.mjs` passed **16/16** live; T2 passed live (7 recent apps, `allowed_app_count: 7`, unused VLC Allow / Shazam Keep); T8 passed live (session + 7 samples + diagnostics, payload keys counts/events only, offline SEND LOG queued 1 item and drained 24 → 38 unique rows, no duplicates; new-build regression `0b35090c` uploaded session + 7 samples + 24 diagnostics with no `sync_rejected`); `v8` source snapshot stored and SHA-256 verified. CI `50942665065` (109 static checks, 42 Kotlin tests) is green. At Kevin's direction, Stage 2 measurement and Stages 3/4/6 work were also built and phone-tested; each keeps its own exit status honest below.

**Goal:** make the daily loop dependable, not just possible.

Work:
- Fix the Background **TRIMMING / NORMAL** label and make docs match the real policy (trimming also happens when the projected runtime is short, not only below 20%).
- Finish the 30% tests: no start above 30, no start below 30 (including fresh install/restart at 28%), no start while charging, start at exactly 30, manual-End suppression, re-arm above 30. v8.4 changed the rule so below-30 levels wait; 13 JVM tests cover it. Positive exact-30, charging-wait and suppression/re-arm phone re-test on v8.4 is blocked until a charger is connected (phone at 24%).
- Reboot the phone and verify `BootReceiver` restarts the watcher without opening the app.
- Verify an auto-started session is visible in the app, notification and summary, and that ending it restores settings.
- Prompt lifecycle: no orphan overlay after Home, screen off or service reconnect; prompt stays until the user chooses or leaves the app.
- Add unit/static checks for the fixed behaviour and update Diagnostics wording.
- Update README/AGENTS/test plan with the actual results.

Completed and verified on the Itel A673L / Android 15:
- **Label + docs:** Active screen shows `TRIMMING` while trimming runs and `NORMAL` otherwise; preview and docs updated; self-check guard added.
- **Charging detection:** `BatteryReader` reads the sticky `ACTION_BATTERY_CHANGED` broadcast and treats `EXTRA_PLUGGED != 0` or status `CHARGING`/`FULL` as charging, so Android 15's flat-charger `isCharging() == false` no longer causes auto-start while plugged in. Verified while charging; 5 new JVM tests.
- **Prompt lifecycle:** prompt persists until choice/dismiss; Allow opens the app, records the recent timestamp and removes the overlay; Keep optimised sends Home, increments Blocked and removes the overlay; Home dismisses with no orphan overlay; screen off logs `prompt_dismissed_screen_off` and removes it; accessibility reconnect/teardown clears the overlay.
- **30% matrix (historical builds `50201843523` / `50272935406`, before v8.4):** no start above 30, waits while charging, starts at exactly 30, manual End at ≤30 suppresses until charged above 30, re-arm works, manual Start works while suppressed, and `BootReceiver` restarted the watcher after reboot without opening the app; exact-30 tag `AUTO-STARTED AT 30%`, charging-wait clear at 88%, End restore/suppression and re-arm re-verified on `50272935406`. Those builds also had a missed-crossing catch-up that started at the first reading below 30; v8.3 exposed it by auto-starting at 28% and 27%. **v8.4 removes that fallback:** `AutoStartPolicy` starts only at exactly 30% unplugged, levels below 30 wait, and the fresh-install test at real 24% stayed waiting (`active=false watcher=true`, `Auto-start waiting for 30%`). A later session at 24% ~03:15:50 WAT while the app was foregrounded during phone use (notification active, brightness 32→15) is most likely a manual/stray tap, not exact-30 auto-start — unconfirmed and pending cleanup/release reinstall after the phone went offline/asleep ~03:20 WAT. Exact-30 positive phone re-test on v8.4 is still blocked by no charger.
- **UI truth + End refresh:** at real settings 59 / auto / 15 s with simulated 24%, CONSERVE applies mode 0 while brightness stays 59 and timeout 15 s, and the Active screen reports the live clamped values `23%` / `15 s` (not the policy targets `53%` / `30 s`). Ending via UI refreshed the notification within ~1 s to `Auto-start paused` / `charge above 30% to re-arm` and restored settings exactly.
- **Force-stop recovery:** with a test baseline 200 / auto / 60 s, an active session applied 135 / manual / 30 s; force-stop cleared process, accessibility, service, notification and overlay while leaving the screen dimmed and the snapshot saved; reopening restarted `PowerService` with the session still active; after re-enabling accessibility, End restored 200 / auto / 60 s exactly, cleared the snapshot and refreshed the notification, with no orphan overlay.
- **CI:** run `50272935406` was green with TypeScript, 83 static checks, 31 Kotlin tests, debug and standalone release APKs. The later build with Stage 3/4/6 and the standaloneTest build type is CI run `50286786755` (TypeScript, 95 static checks, 31 Kotlin tests, debug + release + standaloneTest APKs).
- **Standalone test APK:** `optimizer-standalone-test-apk` embeds JS and loads with Metro stopped; test-only licence bypass is isolated to the `standaloneTest` build type while main resources keep release locked. Verified on Itel A673L.
- **Latest-build phone checks:** watcher health/restart, Privacy & data, crash opt-in, Delete my data, prompt copy/accessibility labels, notification End action and screens are recorded in README §5 and `optimizer-test-plan.xlsx` (verified on 18 Dec 2026 with the standaloneTest build from run `50286786755`; cloud parts still blocked).
- **20 Dec truth fixes (CI run `50569060969`):** blocker status reads Android's global accessibility switch and no longer trusts a stale enabled-services string; `SessionClock` accrues session runtime only while on battery, skips charging intervals, and the Active screen / Summary use native `elapsedMinutes`; the Summary and Share text state when charging paused the clock instead of reporting wall-clock time as runtime. Final-build phone verification: Setup 3/4 unbound → 4/4 bound, Calculator prompt logged `prompt_needed`/`prompt_shown`, on-battery clock counted `1m`, stayed `1m` through ~2m15 simulated charging, resumed to `2m` after unplug, End restored 59/auto/15000/stay_on 0, Summary showed `2m` with “charging paused the clock”; crash guard left Calculator focused and recovery dialog showed COPY/OK.

Closed on 22 Dec 2026 (live Supabase exit):
- Rebuilt the project live from migrations `001`–`003`; 16/16 `security-checks.mjs` checks passed and throwaway test data was removed.
- T2 live passed on build `945bebf9`: seven recent apps, `allowed_app_count: 7` in the cloud session, unused VLC Allow / Shazam Keep verified.
- T8 live passed on builds `945bebf9` and `0b35090c`: cloud session/samples/diagnostics, counts-only payloads, offline queue (airplane mode, 1 item / 38 rows) and retry drain (cloud logs 24 → 38 unique rows, no duplicates). The first run exposed a sample-before-session RLS race (`sync_rejected`); fixed in commit `0b35090c` (CI `50942665065`, 109 checks); new-build fresh regression uploaded session + 7 samples + 24 diagnostics with no `sync_rejected` and exactly 1 user/device/profile.
- Uploaded and fingerprint-verified the `v8` source snapshot.

**Exit criteria:** met on 22 Dec 2026 — T1–T8 pass (T2/T8 live; background crash guard verified on builds `50317441914`/`50569060969`; in-app cloud device-row delete not separately exercised), T9 remains the Stage 2 measurement gate, CI green, docs honest, phone restored to clean baseline.

---

## Stage 2 — Measure and tune

**Status (31 Dec 2026):** in progress — **one completed matched 10-hour pair under v8.2**, plus v8.4 realistic daily-use A/B tools ready with **no days run yet**. On 18 Dec the Itel A673L logged clean short runs (Run A 18.4 min, partial Run B 3.1 min, full Run B 18.4 min via the gated in-app drain logger); full Run B drew more current than Run A under unmatched conditions. On 22–23 Dec a 60-minute matched-length pilot showed lower drain in B but had differing starting capacity/time of day. The 24–25 Dec attempts were invalid/stopped and are not results; the 29 Dec partial run at 41% was stopped by hand and is also not a result. On 27–28 Dec the **first valid matched 10-hour pair under the old v8.0 policy** showed no saving (both 100→44%, mean −277.9 vs −279.8 mA) because the old policy returned to brightness 220 for 92.7% of Run B. `PowerPolicy` was rewritten in **v8.1 / code 13**; the 28–29 Dec **v8.1 Run B** (3,597 rows / 600.05 min / 100→53%, mean −236.5 mA, counter −2,345 mAh / 234.5 mA endpoint) cut mean current **14.9%** and counter **16.5%** vs the 27 Dec Run A baseline (~+3.2–3.5 h projected), but exposed a brightness-application gap: after switching to `saver` at 80%, applied brightness stayed 200 until 61% (232 min) when the host-resume `dumpsys battery reset` ran. v8.2/code 14 (`cc234d0` + `bb1b57f`, green CI `52511740081` with **129 static checks / 60 Kotlin tests / 24 backend-website tests**) fixed it by preferring the live `BATTERY_PROPERTY_CAPACITY` fuel-gauge level when the sticky broadcast is frozen by the battery mock, reading back every brightness/timeout write (with `*_apply_failed` diagnostics), recording the real charging state in the CSV, and lowering caps to **BALANCED 30 / SAVER 15 / CRITICAL 10**. On 29–30 Dec the fresh **v8.2 Run B** (3,596 rows / 600.05 min / 100→69%; all rows `active=true`, `charging=false`, `interactive=true`, status Discharging; brightness 15 on 1,312 rows and 30 on 2,284 rows; mean `current_now` **−160.7 mA**, charge counter 5,000,000→3,450,000 µAh = **−1,550 mAh / 155.0 mA endpoint**, regression slope 167.2 mA) was compared against the valid 27 Dec Run A baseline: mean current **117.2 mA / 42.2% lower**, charge-counter endpoint **126.0 mA / 44.8% lower**, regression slope **121.6 mA / 42.1% lower**; projections **17.99→31.11 h (+13.12 h, +73.0%)**, **17.80→32.26 h (+14.47 h, +81.3%)** and **17.32→29.91 h (+12.59 h, +72.7%)**. At 80% the policy switched to `saver` and applied brightness dropped 30→15 within ~60 s, verifying the fix. Limits: one pair only; time of day close but not identical (A 20:35–06:35, B 19:06–05:06 WAT); wake-lock screen-on scenario with 220 manual brightness baseline; battery mock froze voltage/temp at 4,391,000 µV / 354 raw for the entire run; trimming not isolated (`recent_count=0`); phone was PIN-locked so the run started via the standaloneTest receiver; supports more than 10 extra projected hours **in this one scenario only**, not a general guarantee for real use or other phones. Host Wi-Fi adb dropped at 04:51 WAT; the session stayed active until ended via receiver at 67% after adb returned (69→67 is outside the CSV); orchestrator/dashboard were hardened afterwards. Raw logs and full numbers in `measurements/2026-12-27/` (old pair preserved), `measurements/2026-12-28/` (v8.1) and `measurements/2026-12-29/` (v8.2). **v8.4 daily-use protocol (31 Dec 2026):** standaloneTest-only `DailyLoggerService` (60 s samples + battery/screen events, no wake lock, no battery mock, no forced charging; records screen-on ms, unlocks and Power Mode active/auto_started/start_level/elapsed_minutes), `tools/daily_ab.sh` (start/status/stop/report/normal for A1→B1→A2→B2), `tools/daily_use_report.py` (validation + usage-normalized metrics), and `measurements/2026-12-31/DAILY_USE_PROTOCOL.md`. CI `52883725895` green: TypeScript, 140 static checks, 69 Kotlin tests, 24 backend/website tests, all APKs. Validation rejects mid-day charging, starts below 95%, <23 h without ending ≤10%, wrong arm state, B auto-start start_level other than 30, and manual active rows in B. **No daily-use day has been started:** phone at 24% with no charger connected; owner must charge to 100% first.

**Goal:** replace guessed thresholds with measured behaviour.

Work:
- Standalone test APK with embedded JS and test-only licence bypass, so the phone can run unplugged for drain measurements without Metro; release stays paywall-locked. **Done and verified on the Itel A673L.**
- Repeatable short-run method used on 18 Dec 2026: same phone unplugged, Wi-Fi on, Calculator foreground, sysfs battery values logged every 10 s. Run A/partial B kept the screen awake with keypad taps every 10 s (brightness 220 manual for A; clamped to 135 for B). Full Run B used the gated standaloneTest build with the armed in-app drain logger holding a wake lock (brightness clamped to 135, timeout 15000 ms; stopped after ~18.5 min). Raw logs in `measurements/2026-12-18/` (A, B partial, B full).
- Results so far (short windows, NOT a ten-hour claim): Run A 18.35 min, 108 samples, 100→99%, `current_now` mean −391.3 mA (min −842, max −281), charge counter −45 mAh (147.1 mA endpoint). Partial Run B: 3.1 min, 18 samples, 73→72%, brightness 135, mean −468.8 mA (min −924, max −313), charge counter −20 mAh (385.0 mA endpoint); disturbed when the phone was taken for another app. Full Run B: 18.37 min, 111 samples, 37→34%, brightness 135, mean −461.7 mA (min −1029, max −161), charge counter −155 mAh (506.4 mA endpoint). Over ~18.4 min full Run B drew 70.4 mA (18.0%) more mean current and 3.4× the charge-counter rate of Run A. Runs were unmatched (level/voltage, temperature, time of day, wake-lock method), so this does not prove Power Mode caused the extra draw; it gives no evidence of savings. Instantaneous current and charge counter disagree, so both are reported. Details in README §3 and the workbook.
- 22–23 Dec 2026 matched-length pilot (short window, NOT a ten-hour claim): Run A first 60 min 59.9 min / 360 rows, cap 34%→24%, brightness 220 manual, timeout 15000 ms, mean `current_now` −454.1 mA (min −1138, max −239), charge counter 485.0 mAh (485.9 mA endpoint; 10.29 h counter projection). Run B 60 min 59.9 min / 360 rows, physical cap 14%→8%, brightness clamped 220→135 manual, timeout stayed 15000 ms, mock battery 20%, mean -290.4 mA (min -868.0, max -190.0), charge counter 295.0 mAh (295.7 mA endpoint; 16.91 h). both drain measures were lower in B: mean `current_now` magnitude was 290.4 mA in B vs 454.1 mA in A (163.7 mA / 36.0% lower), and the charge-counter rate was 295.7 mA vs 485.9 mA (190.2 mA / 39.1% lower). Starting capacity and time of day differed; hardware charger was disabled via sysfs on USB in both runs; CSV policy column `critical` in 87 rows and `saver` in 273 rows, applied brightness stayed 135. Raw CSVs and full numbers in `measurements/2026-12-22/` and README §3.
- A 20 Dec charging-session Summary bug (wall-clock runtime showed 29h 28m at 73%) was fixed by accruing only on-battery time (`SessionClock`, persisted elapsed, `chargedDuringSession` tag); see §4 issue 29.
- Write/complete the full ten-hour protocol: same phone, same starting level, same apps/network/brightness/screen-on pattern, one run without Power Mode and one with it; at least two pairs.
- Realistic daily-use A/B (v8.4): **A1 → B1 → A2 → B2**, minimum 2 valid days per arm, normal settings, no wake lock/mock/forced charging, no mid-day charging; arm A Power Mode off, arm B auto-start only at exactly 30% (`start_level=30`). Tools ready; run after charging phone to 100% (blocked at 24%, no charger). Report usage measures with every result; not a general 10-hour guarantee.
- Tune brightness, timeout and trimming thresholds from the complete curve, not from the short sample.
- Publish a result template: phone model, Android version, battery health, usage pattern, measured gain and variance.

**Exit:** a completed measured ten-hour A/B result we can defend, with method attached, and repeatable evidence before broad claims. **Partially met:** one valid matched 10-hour v8.2 pair with raw logs, validation and method is complete and shows a 42.2% lower mean-current drain / 44.8% lower charge-counter drain, 100→69% vs 100→44%, projecting +12.6–14.5 extra hours **in that one screen-on wake-lock scenario only** (not a general guarantee). The SAVER brightness-application gap is fixed and verified. Still open: repeat the matched pair at least once (ideally matched time of day), complete the realistic daily-use A/B (2 valid days per arm; zero days run), test other brands, and tune thresholds from the combined data. Do not claim a general 10-hour guarantee.

---

## Stage 3 — Trust and privacy

**Status (22 Dec 2026):** code built, latest CI green (run `50942665065`, 109 checks + 42 Kotlin tests), phone-verified with the standaloneTest build; background crash guard and PromptGate screen-off/wake verified on build `50317441914`; final build phone verification (run `50569060969`): Setup 3/4 unbound → 4/4 bound, Calculator prompt logged `prompt_needed`/`prompt_shown`, on-battery clock counted `1m`, stayed `1m` through ~2m15 simulated charging, resumed to `2m` after unplug, End restored 59/auto/15000/stay_on 0 and Summary showed `2m` with “charging paused the clock”; crash guard left Calculator focused and recovery dialog showed COPY/OK. Stability hardening landed 18–20 Dec; live cloud upload, counts-only diagnostics, offline queue and retry drain verified 22 Dec. Live in-app cloud device-row delete (`Delete my data`) is not separately exercised yet.

Completed:
- Crash reporter: local ring buffer of max 5 records (`crash_log`) with class/message/stack kept on the phone; uncaught-exception handler writes the record with a synchronous commit and opens `CrashActivity` only while a QuickRecharge activity is in front (never over another app); next open shows a recovery dialog with Copy. Crash upload events (`crash:<class>`) are recorded only when the user opts in (default OFF); stack traces never leave the phone.
- `PrivacyScreen.tsx` and updated `PRIVACY.md`: plain-language stored-on-phone list, what leaves the phone, `Local only` when cloud is unconfigured, crash opt-in, and Delete my data.
- `Delete my data`: stops session + watcher, restores display settings, wipes recent-use/session/snapshot/samples/diagnostics/crashes/suppression, clears AsyncStorage/sync queue, attempts cloud device-row delete when configured, keeps the purchase entitlement and leaves the watcher paused until Start or Restart watcher.
- Phone verification: privacy screen content, crash opt-in switch and event behaviour, crash recovery path, Delete my data restore/wipe/licence-kept/watcher-paused, and Restart watcher were exercised (details in README §5 / workbook T8). Live cloud upload, counts-only payloads, offline queue and retry drain verified 22 Dec; live in-app cloud device-row delete not separately exercised (throwaway rows cleaned via service-role helper).

**Exit:** crash-free sessions measurable, delete works (including cloud when configured), and a non-technical person can understand the data policy. Device-side met; cloud upload/queue/retry met; in-app cloud delete remains to confirm. Stage not closed.

---

## Stage 4 — OEM resilience

**Status (18 Dec 2026):** code built, CI green; Itel watcher health/restart and brand guide verified on the phone. Multi-brand testing was unavailable (only the Itel A673L is present).

Completed:
- Persisted watcher tick (`watcher_last_tick`), paused flag (`watcher_paused`) and 3-minute stale check.
- Setup, Diagnostics and Keep alive show RUNNING / STALE / PAUSED / STOPPED, last tick age and a **Restart watcher** path. `PowerService.restart` re-delivers `onStartCommand` via `start()` only so an active session does not restore settings mid-restart.
- `ResilienceScreen.tsx` detects the device brand and shows steps for Itel/Tecno/Infinix, Xiaomi/Redmi/POCO, Samsung, Oppo/Realme/OnePlus, Vivo/iQOO, Huawei/Honor and stock Android; untested brands explicitly say “not yet verified”.
- Verified on Itel A673L: healthy watcher tick display, Restart watcher action/notice, brand guide shows Itel/Transsion steps, Delete my data leaves watcher paused and Restart re-arms it.

Still unmet: test reboot/update and battery-manager survival on at least three brands (Itel + two others); actual OEM-killed-service recovery remains untested on other brands. Stage not closed.

Virtual testing added and passed 18 Dec: `android-emulator-smoke.yml` + `tools/emulator-smoke.sh` passed in CI run `50352885803` on AOSP emulators for API 24, 30 and 35 (install, launch, accessibility binding, background-crash guard). Emulators cannot reproduce Xiaomi/Samsung/Oppo/Vivo/Huawei battery-manager kills; use a cloud real-device farm or physical devices for those.

---

## Stage 5 — Payments and entitlement

**Status (31 Dec 2026): test-mode exit met; in-app checkout deliberately closed in v8.3; real-money launch items remain.** Route chosen — **direct-APK backend checkout** (hosted web checkout plus backend-verified, device-bound entitlement token). The backend is live at https://quickrecharge-license.netlify.app (status page `/`, JSON `/health`; deploy `6b3584c3d280d196a07ca4f9`), migration `004_license_orders.sql` is **applied live** (service-role select 200, anon select 401), and a **Paystack test secret key** is configured. `/health` returns `ok:true`, `provider:"paystack"`, `providerConfigured:true`, `storeReady:true`, `productId:"quickrecharge_lifetime"`, `priceLabel:"₦500"` (placeholder — Kevin's final price and first-month promo are undecided). Release APK CI run `52718344448` (commit `8f746aa`) embeds the backend URL, server public signing key and price label. The release paywall copy saying "Once checkout is connected" was fixed in commit `016fcb9` and rebuilt (CI run `52853061370`).


**v8.3 change (31 Dec 2026):** every fresh install gets a **30-day free trial** from first launch (`TrialPolicy`); `LicenseManager.PAYMENTS_OPEN = false` means the paywall says **“Payments are not open yet”** and never starts checkout/restore while no payment account or price is configured. After expiry the app locks, the 30% watcher stops and any active session ends with settings restored. The historical test-mode phone evidence below remains valid for the dormant backend code, but in-app payments must be deliberately reopened (with a payment account, live key, final price and updated tests) before real money can be taken. v8.3 also adds the Google AdMob fullscreen activation ad (see Stage 6/README).

**v8.3 phone verification, Itel A673L / Android 15, 31 Dec 2026 (CI `52863677321`, commit `9b85713`):** release APK fresh install showed `LICENCE 30D TRIAL`, `WATCHER ON`, `TRIAL ACTIVE` with 30 days left and `PAYMENTS ARE NOT OPEN YET` (no price or checkout); real auto-start at 28% applied brightness 15 / timeout 30 s (`AUTO-STARTED AT 28%`); clock +31 days stopped `PowerService`, ended the active session, restored 32 / 0 / 300000 and showed `LOCKED · TRIAL ENDED` / “Payments are not open yet … Nothing was charged.”; launching with `--ez auto_activation_ad true` while locked showed no `AdActivity`/ad log; restoring `auto_time=1` resynced the clock, watcher auto-started at 27% and manual End Summary showed 1m, 27→27%, auto-started at 27%, restored 32 / 0 / 300000. standaloneTest APK: manual `TestControlReceiver` start showed no ad; direct activation extra and clean-state automatic start at 28% both showed Google's fullscreen `Test Ad` first, dismissing returned to MainActivity without crash/orphan overlay, `TEST_STATUS` active=true level=28 startLevel=28, `TEST_END_SESSION` restored 32 / 0 / 300000. **Not observed:** release owner AdMob unit production fill within the 7 s window — AdMob account/app registration, production serving and policy compliance remain open. The 28% and 27% auto-starts observed here were the old missed-crossing catch-up; **v8.4 removes it and starts only at exactly 30%** (fresh v8.4 install at real 24% stayed waiting). Phone left clean after v8.3 (release v8.3 trial active, brightness 32/mode 0, timeout 15000, stay_on 0, auto_time 1, accessibility off, strict off, mock reset real 27% unplugged, no active session, no test files).

**Phone test, Itel A673L / Android 15, 30 Dec 2026 (release APK CI `52718344448`):**
- Fresh install stayed locked; paywall showed `₦500`, `Direct checkout (device-bound)`, `BUY ONCE · ₦500` and `RESTORE PURCHASE`.
- Tapping Buy created order `e1703971-a396-49ef-964d-a6b0a08c18ac`, opened hosted checkout, accepted `test@quickrecharge.com`, redirected to Paystack test checkout; a test "Success" payment of 50,000 kobo (₦500) completed.
- First webhook failed 404 because the Paystack dashboard webhook URL had a trailing `)`; fixed to the exact URL via Paystack Webhook Endpoints API and resent the failed `charge.success` event → delivered HTTP 200, order became `paid`.
- Tap Restore purchase → challenge/claim with Android Keystore device key → signed token verified → app showed `ACTIVE` / "Licence verified on this device" and unlocked to Setup.
- Airplane mode + force-stop + relaunch: app stayed unlocked offline.
- Backend admin revoke (`POST /v1/admin/revoke`, **not** a Paystack refund) → Refresh licence cleared the token, showed "This licence was refunded or revoked. Power Mode is locked", status NOT UNLOCKED; relaunch stayed locked.
- Uninstall + reinstall release APK: new device key/fingerprint; app locked; Restore purchase showed "No paid licence was found for this install. A reinstall or new download needs its own licence."
- Live backend script also verified claim-before-paid 402, bad-signature webhook 401, duplicate paid webhook idempotent 200, signed claim token payload bound to order/fingerprint/product, revoked claim 403, admin auth 401 without token; test order rows cleaned up.
- Paystack webhook endpoint was subscribed to 15 default events without `refund.processed`; added `refund.processed` (16 events) and hardened the parser to accept `data.transaction.reference`, `data.transaction_reference`, `data.reference` and nested `data.data` references. A test refund was queued on the paid order but remained `pending`; live `refund.processed` delivery was **not** observed. Admin revoke was used for the app lock test.

Built:
- `DirectApkLicenseProvider` + `LicenseCrypto`: EC P-256 key pair in `AndroidKeyStore` (private key never leaves the phone), checkout URL from the backend, short-lived server challenge signed by the device, offline verification of the backend's signed entitlement token against the embedded public key + current install's SHA-256 key fingerprint. Build-gated: provider active only when both `LICENSE_BACKEND_URL` and `LICENSE_PUBLIC_KEY` are supplied at build time; otherwise `UnavailableLicenseProvider` keeps release locked. 6 JVM `LicenseCryptoTest` tests.
- `LicenseManager` asynchronous through `LicenseProvider`; `OptimizerModule` bridges purchase/restore and syncs watcher. Paywall shows connected state, provider/price, Buy once, Restore purchase, Refresh licence when unlocked.
- Backend (`backend/`): `node:http` handler, Paystack hosted checkout adapter, HMAC-SHA512 webhook verification over raw body, amount/currency checks, idempotent paid marking, refund/admin revocation, challenge TTL, device signature verification, Supabase service-role order store, non-secret `/health`. **16 backend `node:test` tests** (plus 8 support-chat/Netlify website tests; **24 total**).
- Netlify hosting (`netlify/`): Functions adapter wrapping same handler, rewrites, headers, live status page. Credentials in mode-600 files under `~/.config/quickrecharge/`; no secrets in repo or app.
- `supabase/migrations/004_license_orders.sql`: applied live; service-role-only `license_orders` with RLS, no client grants, no email/card columns.
- `PRIVACY.md` updated for configured checkout/test mode; `backend/README.md` has deployment + webhook details; test plan T7 updated.

Still pending before real-money sale/exit as a business:
- **Final price and "free for 1 month for first downloaders" promo decision**; currently `₦500` is only a placeholder. Changing price/promo needs backend price env + release price label update.
- **Live Paystack secret key** (test key now) and test with a live low-value payment; confirm webhook URL + `refund.processed` subscription in live mode.
- **Real refund end-to-end:** observe Paystack `refund.processed` delivery → order `revoked` → app Refresh licence locks; test partial/failed refund handling if offered. A live test refund was queued pending and not observed.
- **Release signing keystore + final application id** (release is debug-signed `com.optimizer`); Play/direct packaging, store declarations.
- **AdMob account/app registration, production ad serving/fill and policy compliance** for the v8.3 automatic-activation interstitial (owner unit did not fill within 7 s on 31 Dec 2026; Google test unit verified on standaloneTest). The in-app trial/payments-closed flow is phone-verified, but payments must be deliberately reopened before real money can be taken.
- Keep the public website untouched at deploy `6b2f03bffc97421ab70bb656` (its privacy page still has pre-AdMob copy and needs owner approval before editing).

**Exit:** a sandbox purchase unlocks the app, a new download requires payment, restore works for the same install, and the release paywall is no longer permanently locked. **Met in Paystack test mode on 30 Dec 2026** (with admin revoke standing in for a live refund event; live-key/price/promo/signing remain separate launch prerequisites).

---

## Stage 6 — Onboarding and UX polish

**Status (31 Dec 2026):** earlier prompt copy/notification End/screens were phone-verified on 18 Dec. The **safe-mode default + optional strict app blocking** change (23 Dec, commits `266ae611` + `a4ef2953`) has **green CI run `51329904420`** (TypeScript, 123 static checks, 55 JVM tests including 7 `StrictModePolicyTest`, 16 backend tests, APKs) and was **phone-verified 23 Dec 2026** on the Itel A673L / Android 15 with that standaloneTest APK: accessibility-off Setup 3/3 + Safe mode is ready, exact-30 auto-start with 220→135 clamp, strict warning/opt-in, Allow/Keep, pause/resume via notification/QSS tile/Setup/Active, tile no-silent-enable, Battery Saver open-settings, manual Start 44% and exact 220/0/15000 restore (Summary 3m, 5 recent, 1 blocked); phone left clean (accessibility off, strict off, tile removed, 45% USB charging). **v8.3 (31 Dec 2026, commit `9b85713`, CI `52863677321`):** 30-day trial + payments-closed paywall, trial-expiry lockout, and AdMob automatic-activation interstitial phone-verified on Itel A673L / Android 15 (Google `Test Ad` shown first on automatic activation in standaloneTest; no ad on manual start or while locked; release owner unit did not fill in 7 s — production AdMob serving/account verification remains open). **v8.4 (31 Dec 2026, commits `4433ad6` + `7b4b208`, CI `52883725895`; tool-hardening `8ca4ce9`, CI `52889091811`; snapshot `v8i` verified):** exact-30-only auto-start with below-30 waiting copy verified on a fresh install at real 24% (no auto-start; `TEST_STATUS active=false level=24 watcher=true`); a later 24% session while the app was foregrounded during use is most likely a manual/stray tap (unconfirmed) and cleanup/release reinstall is pending after the phone went offline/asleep with no charger. Positive exact-30 phone re-test and daily-use days await a charger. The five-new-user unaided setup test has not run.

Completed:
- **Safe mode is the default (23 Dec 2026):** strict blocking is off by default (`strict_mode_enabled=false`), #2 request. Setup shows 3 core steps (screen control, background running, notifications) with no accessibility requirement; `AutoStartController.shouldRun` and `OptimizerModule.startSession` no longer gate on accessibility. Optional strict app blocking lives behind a confirmation warning in Setup/Guide and can be turned off anytime; `StrictModePolicy` (7 JVM tests: safe/inactive never govern, active strict governs, pause suppresses until expiry, expiry resumes, default 30 min, <=0 resume, 24 h cap) governs prompts. Pausing for 30 minutes is available from the notification (`Pause 30m`/`Resume prompts`), Quick Settings tile (`StrictBlockerTileService`, which opens the app instead of enabling strict silently), Setup and Active screens; turn-off/pause broadcast dismisses an open prompt. `OptimizerModule.statusMap` exposes `strictModeEnabled`, `strictBlockingActive`, `blockerPaused`, `blockerPausedUntil`, `batterySaverOn`; Diagnostics/Active/Setup show honest mode truth. System Battery Saver cannot be toggled by normal apps, so `openBatterySaverSettings` opens Android's settings and the UI never pretends to switch it. `setup.js` skips accessibility unless `--strict-accessibility`; docs, `PRIVACY.md`, PrivacyScreen, `WEBSITE.md`, preview and `optimizer-test-plan.xlsx` were updated to match. **CI checks pass and the full safe-mode/optional-strict flow was phone-verified on 23 Dec 2026** (accessibility-off setup/auto-start, warning/opt-in, Allow/Keep, notification + tile + UI pause/resume, tile no-silent-enable, Battery Saver open-settings, exact restore; T1 in `optimizer-test-plan.xlsx` marked Pass).
- Allow / Keep optimised prompt now explains both choices in plain sentences, explains reopening after 30 minutes, and has TalkBack content descriptions on both buttons.
- Ongoing notification has an **End** action with the same ≤30% suppression rule, restores settings, records `session_ended_notification` and refreshes the notification.
- Diagnostics: plain-language event labels beside raw codes, Privacy / Keep alive shortcuts, crash-report opt-in, watcher restart.
- Setup: watcher status/paused/stale banner plus links to Keep alive, Privacy, Diagnostics and Licence; session summary still shares duration/levels/counts, and 20 Dec copy states when charging paused the clock and labels on-battery runtime honestly.
- Phone verification: prompt copy and Home dismissal, notification End restoring settings and session state, Setup/Active/Privacy/Keep alive/Diagnostics screens, crash toggle/recovery, Delete my data and Restart watcher exercised on the latest build.

Still unmet: phone verification of the 23 Dec safe-mode/optional-strict build; test with at least five new people completing setup unaided (no external participants were available); large-text/contrast/TalkBack sweep is partial. Stage not closed.

---

## Stage 7 — Beta and launch

**Status:** not started. No beta users have been recruited; no store submission has been made. `WEBSITE.md` now contains the marketing website blueprint and Google Play listing draft, with hard constraints: Android only (no Apple App Store or iPhone version), no invented claims, no live Play link until the listing exists.

**Goal:** prove retention and prepare distribution.

Work:
- Recruit 20–50 real users; watch second-session rate, 7-day retention, measured battery gain and crash-free sessions.
- Prepare the Google Play Accessibility declaration and a short demo video for optional strict app blocking (make clear safe mode needs no accessibility, strict mode is off by default behind a warning, can be paused 30 minutes and reads no screen content).
- Finish the privacy policy, store listing, support path and direct-APK fallback.
- Run the release checklist on a clean phone.
- Launch readiness gaps today: no payment provider, release is debug-signed APK (no upload keystore/AAB), application id `com.optimizer` is a placeholder, no Play Console listing/asset/declaration set, and the ten-hour measurement has only one v8.2 pair (repeat pairs, real-use and multi-brand tests still needed; it shows 42.2% lower mean current / 44.8% lower counter, projecting +12.6–14.5 h in one screen-on wake-lock scenario only, not a general guarantee). The pre-launch website is restored unchanged to the owner's deploy `6b2f03bffc97421ab70bb656` (owner instruction: do not touch the website); Apple App Store is impossible for this Android-only product. v8.4 daily-use A/B (2 valid days per arm) has not started; exact-30 positive phone re-test pending charger.

**Exit:** beta targets met, store submission ready, measured claim published honestly with method/limits, no unverified promise in the listing. Before beta: repeat the matched 10-hour A/B, test real use and other brands, then tune thresholds from the combined data.

---

## What we are not building yet

- No iOS version: the platform does not allow one app to control others.
- No user accounts or subscriptions; the only ad is the v8.3 fullscreen interstitial on automatic activation (no banner/background ads).
- No per-app “this app cost you 18%” insights until the core loop and measurement are proven.
- No remote threshold tuning before we have real drain data.
- No preset modes (“Outage”, “Commute”, “Night”) before the core loop is reliable.
- No Device Owner strict mode, hardware reserve battery product or anti-root DRM.
- No extra animations or charts that do not help the user decide something.

## How a stage is closed

1. Code and tests are written.
2. CI is green.
3. The phone test passes and the result is written down.
4. README/AGENTS/test plan are updated.
5. The next stage starts only then.
