# Optimizer / Power Mode — staged roadmap

Owner: Kevin. Started: 18 Dec 2026. Updated: 18 Dec 2026. Current app version: **v8.0 (code 12)**.

This is the plan for turning the current prototype into a product that is honest, reliable and sellable. We improve **one part at a time**. A stage is not finished until it passes on a real phone, CI is green and the docs say exactly what was and was not proven.

## Rules for every stage

1. **Prove it before claiming it.** Code that compiles is not a feature. A feature is finished only after a phone test.
2. **No silent failures.** Every failure goes through `Diag.record`; logs carry counts and event names, never app names or screen content.
3. **Measured, not promised.** No “10 hours” guarantee. We publish measured improvement with the test method.
4. **One focus per stage.** No starting the next stage while the current exit criteria are unmet.
5. **Leave the phone safe.** Record original settings before tests, remove test builds, reset battery simulations and restore brightness, timeout, accessibility and charging state.
6. **Do not sell until the licence path is real.** Release builds stay locked while the payment provider is not connected.

## Stage overview

| Stage | Focus | Status |
|---|---|---|
| 0 | Baseline truth: v8 compiled, paywall lock and core flows proven | **Done** — CI green (run `50272935406`), release lock and core flows verified on Itel A673L / Android 15 |
| 1 | Core loop hardening: 30% start, suppression, boot, prompt lifecycle, UI truth | **Core loop verified on Itel A673L; exit blocked on live Supabase steps (migration 003, 15-check security script, cloud T2/T8, v8 source snapshot)** |
| 2 | Measure and tune: real 10-hour A/B drain test, thresholds from data | Not started (blocked until Stage 1 exit) |
| 3 | Trust and privacy: crash reporting, privacy policy, delete my data | Not started |
| 4 | OEM resilience: reboot/update recovery, per-brand battery-manager help, more phones | Not started |
| 5 | Payments: real provider, restore, reinstall/re-download entitlement | Not started |
| 6 | Onboarding and UX polish: setup success, prompt clarity, accessibility | Not started |
| 7 | Beta and launch: real users, store policy, support, measured claims | Not started |

---

## Stage 0 — Baseline truth

**Goal:** know exactly what v8 does today.

Done:
- CI builds debug and release APKs; TypeScript, 83 static checks and 31 Kotlin unit tests pass (latest run `50272935406`, commit `99e817b3`).
- Release APK stays honestly locked on the paywall; no provider is connected. Locked state verified on Itel A673L for run `50170570704`; latest release APK was built by CI and the paywall code is unchanged.
- On the Itel A673L / Android 15: guided setup reaches 4/4, manual Start/End works, brightness and timeout are applied and restored, the 30-minute recent rule works, Allow opens an app and refreshes its window, Keep optimised sends it Home and increments Blocked, Home dismisses a prompt without leaving an overlay.
- A UI truth bug was found: the Active screen said Background **PAUSED** while trimming was actually active. Fixed and verified in Stage 1 (`TRIMMING / NORMAL`).

Resolved in Stage 1 on the same phone:
- Auto-start at exactly 30%, never above 30%, waiting while charging (including weak chargers), and starting at a missed lower reading.
- Manual End at or below 30% suppresses auto-start until the battery rises above 30%; manual Start still works while suppressed; re-arm clears suppression above 30%.
- Reboot/update watcher restart (`BootReceiver`) and auto-started session shown in the app (`AUTO-STARTED AT 30%`), notification and summary.

**Exit:** met on the phone. Stage 0 closed.

---

## Stage 1 — Core loop hardening

**Status (18 Dec 2026):** core loop verified on the Itel A673L / Android 15; CI run `50272935406` green at `99e817b3`. Exit is blocked only on live Supabase steps: migration 003, the 15-check security script, T2/T8 cloud rows and the v8 source snapshot. `src/config.ts` holds placeholders and no project credentials exist in the workspace, so those steps could not be run. Stage 1 is not closed and Stage 2 has not started.

**Goal:** make the daily loop dependable, not just possible.

Work:
- Fix the Background **TRIMMING / NORMAL** label and make docs match the real policy (trimming also happens when the projected runtime is short, not only below 20%).
- Finish the 30% tests: no start above 30, no start while charging, start at 30, start at a missed lower reading, manual-End suppression, re-arm above 30.
- Reboot the phone and verify `BootReceiver` restarts the watcher without opening the app.
- Verify an auto-started session is visible in the app, notification and summary, and that ending it restores settings.
- Prompt lifecycle: no orphan overlay after Home, screen off or service reconnect; prompt stays until the user chooses or leaves the app.
- Add unit/static checks for the fixed behaviour and update Diagnostics wording.
- Update README/AGENTS/test plan with the actual results.

Completed and verified on the Itel A673L / Android 15:
- **Label + docs:** Active screen shows `TRIMMING` while trimming runs and `NORMAL` otherwise; preview and docs updated; self-check guard added.
- **Charging detection:** `BatteryReader` reads the sticky `ACTION_BATTERY_CHANGED` broadcast and treats `EXTRA_PLUGGED != 0` or status `CHARGING`/`FULL` as charging, so Android 15's flat-charger `isCharging() == false` no longer causes auto-start while plugged in. Verified while charging; 5 new JVM tests.
- **Prompt lifecycle:** prompt persists until choice/dismiss; Allow opens the app, records the recent timestamp and removes the overlay; Keep optimised sends Home, increments Blocked and removes the overlay; Home dismisses with no orphan overlay; screen off logs `prompt_dismissed_screen_off` and removes it; accessibility reconnect/teardown clears the overlay.
- **30% matrix:** no start above 30, waits while charging, starts at exactly 30, missed 30 crossing starts at the first lower reading (29), manual End at ≤30 suppresses until charged above 30, re-arm works, manual Start works while suppressed, and `BootReceiver` restarted the watcher after reboot without opening the app (full matrix on build `50201843523`; exact 30 auto-start, tagged `AUTO-STARTED AT 30%`, charging-wait clear at 88%, End restore/suppression and re-arm re-verified on latest build `50272935406`).
- **UI truth + End refresh:** at real settings 59 / auto / 15 s with simulated 24%, CONSERVE applies mode 0 while brightness stays 59 and timeout 15 s, and the Active screen reports the live clamped values `23%` / `15 s` (not the policy targets `53%` / `30 s`). Ending via UI refreshed the notification within ~1 s to `Auto-start paused` / `charge above 30% to re-arm` and restored settings exactly.
- **Force-stop recovery:** with a test baseline 200 / auto / 60 s, an active session applied 135 / manual / 30 s; force-stop cleared process, accessibility, service, notification and overlay while leaving the screen dimmed and the snapshot saved; reopening restarted `PowerService` with the session still active; after re-enabling accessibility, End restored 200 / auto / 60 s exactly, cleared the snapshot and refreshed the notification, with no orphan overlay.
- **CI:** latest run `50272935406` green: TypeScript, 83 static checks, 31 Kotlin tests (14 `PowerPolicyTest` + 12 `AutoStartPolicyTest` + 5 `BatteryChargingTest`), debug and standalone release APKs built.
- **Phone restored:** test build uninstalled, accessibility disabled, battery simulation reset (real 88% USB charging), original 59 / auto / 15 s restored, `stay_on_while_plugged_in=0`, no active session, suppression, snapshot, service or notification left behind.

Still blocked (Stage 1 exit):
- Apply `003_v8_unlimited_apps.sql` to the Supabase project and run the 15-check `supabase/tests/security-checks.mjs` live. Needs the project URL, publishable key and local service-role key; none are present in this workspace.
- Complete T2's live database/seven-app check and T8's phone-to-Supabase upload, offline queue and retry checks (`src/config.ts` placeholders keep cloud sync off).
- Upload the `v8` source snapshot with `node tools/backup-source.mjs --label v8` (needs the service-role key).

**Exit criteria:**
- Functional phone tests T1, T3, T4, T5, T6, T7 pass; reboot test passes; T2/T8 remain Blocked only on the live Supabase steps above; T9 is the Stage 2 measurement gate.
- No dim screen or stuck overlay after force-stop, End or reboot — verified on latest build (force-stop/End) and earlier rebuild test.
- CI green, docs honest, phone restored — done.
- Close Stage 1 only after the live Supabase steps pass; do not start Stage 2 before then.

---

## Stage 2 — Measure and tune

**Status:** not started. Blocked until Stage 1's live Supabase steps are done. No measured 10-hour result exists yet; thresholds remain first guesses.

**Goal:** replace guessed thresholds with measured behaviour.

Work:
- Build a standalone test APK with embedded JS and a test-only licence bypass so the phone can run unplugged for drain measurements without Metro; release stays paywall-locked.
- Write a repeatable drain protocol: same phone, same starting level, same apps/network/brightness, one run without Power Mode and one with it.
- Record levels at fixed intervals; use the on-device samples and the ten-hour log in `optimizer-test-plan.xlsx`.
- Run at least two pairs so one unusual day does not become the product claim.
- Tune brightness, timeout and trimming thresholds from the observed curve.
- Publish a result template: phone model, Android version, battery health, usage pattern, measured gain and variance.

**Exit:** a measured result we can defend, with the method attached. Until then the app says “aims at ten hours”, never “lasts ten hours”.

---

## Stage 3 — Trust and privacy

**Goal:** make the app safe to install and easy to trust.

Work:
- Add a crash reporter with a local ring buffer and opt-in upload; no app names, no screen content, no keystrokes.
- Add a plain privacy policy screen and a working **Delete my data** action.
- Document exactly what is stored on the phone, what is uploaded and how long it is kept.
- Improve Diagnostics: readable event names, copy/export, clear explanation of each permission.
- Verify telemetry still contains counts and events only.

**Exit:** crash-free sessions can be measured, delete works, and a non-technical person can understand the data policy.

---

## Stage 4 — OEM resilience

**Goal:** survive the phones people actually own.

Work:
- Test reboot, update and battery-manager behaviour on at least three brands (for example Itel/Tecno, Samsung, Xiaomi or Oppo).
- Add a short per-brand “keep the watcher alive” guide inside the app.
- Add a watcher health check and a recovery path when an OEM kills the foreground service.
- Keep Android 12+ background-start limits and Android 15 boot restrictions honest in the copy.

**Exit:** the watcher restarts after reboot/update on the test phones, and the app explains what to do when an OEM blocks it.

---

## Stage 5 — Payments and entitlement

**Goal:** charge once, unlock reliably, survive delete/reinstall/re-download.

Work:
- Choose the route: Google Play Billing one-time non-consumable, or direct-APK checkout plus a backend-verified device-bound entitlement.
- Implement the chosen `LicenseProvider`; keep the provider interface so the other route can be added later.
- Test purchase, restore, reinstall, re-download, offline grace and refund/revocation.
- Release builds must unlock only after a real entitlement; no client-only claim of “reinstall-proof”.

**Exit:** a sandbox purchase unlocks the app, reinstall restores it, and the release paywall is no longer permanently locked.

---

## Stage 6 — Onboarding and UX polish

**Goal:** ordinary people finish setup without help.

Work:
- Shorten first run and explain each permission in one plain sentence.
- Make the prompt clear for first-time users: what Allow does, what Keep optimised does, how to get back.
- Test large text, contrast, one-handed use and TalkBack basics.
- Improve the session summary, notification actions and share card.
- Measure setup completion with at least five people who have not seen the app.

**Exit:** five new users complete setup unaided; no confusion blocker remains.

---

## Stage 7 — Beta and launch

**Goal:** prove retention and prepare distribution.

Work:
- Recruit 20–50 real users; watch second-session rate, 7-day retention, measured battery gain and crash-free sessions.
- Prepare the Google Play Accessibility declaration and a short demo video.
- Finish the privacy policy, store listing, support path and direct-APK fallback.
- Run the release checklist on a clean phone.

**Exit:** beta targets met, store submission ready, measured claim published, no unverified promise in the listing.

---

## What we are not building yet

- No iOS version: the platform does not allow one app to control others.
- No user accounts, subscriptions or ads.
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
