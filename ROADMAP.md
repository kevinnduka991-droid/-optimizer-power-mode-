# Optimizer / Power Mode — staged roadmap

Owner: Kevin. Started: 18 Dec 2026. Current app version: **v8.0 (code 12)**.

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
| 0 | Baseline truth: v8 compiled, paywall lock and core flows proven | Mostly done; three auto-start tests still pending |
| 1 | Core loop hardening: 30% start, suppression, boot, prompt lifecycle, UI truth | **Current stage** |
| 2 | Measure and tune: real 10-hour A/B drain test, thresholds from data | Not started |
| 3 | Trust and privacy: crash reporting, privacy policy, delete my data | Not started |
| 4 | OEM resilience: reboot/update recovery, per-brand battery-manager help, more phones | Not started |
| 5 | Payments: real provider, restore, reinstall/re-download entitlement | Not started |
| 6 | Onboarding and UX polish: setup success, prompt clarity, accessibility | Not started |
| 7 | Beta and launch: real users, store policy, support, measured claims | Not started |

---

## Stage 0 — Baseline truth

**Goal:** know exactly what v8 does today.

Done:
- CI builds debug and release APKs; TypeScript, 76 static checks and 24 Kotlin unit tests pass.
- Release APK stays honestly locked on the paywall; no provider is connected.
- On the Itel A673L / Android 15: guided setup reaches 4/4, manual Start/End works, brightness and timeout are applied and restored, the 30-minute recent rule works, Allow opens an app and refreshes its window, Keep optimised sends it Home and increments Blocked, Home dismisses a prompt without leaving an overlay.
- A UI truth bug was found: the Active screen said Background **PAUSED** while trimming was actually active.

Still to prove:
- Auto-start at exactly 30%, never above 30%, waiting while charging.
- Manual End at or below 30% suppresses auto-start until the battery rises above 30%.
- Boot/update restart of the watcher.
- Auto-started session appears correctly in the app and notification.

**Exit:** the three missing behaviours pass on the phone and the defect list is empty or documented.

---

## Stage 1 — Core loop hardening (current)

**Goal:** make the daily loop dependable, not just possible.

Work:
- Fix the Background **TRIMMING / NORMAL** label and make docs match the real policy (trimming also happens when the projected runtime is short, not only below 20%).
- Finish the 30% tests: no start above 30, no start while charging, start at 30, start at a missed lower reading, manual-End suppression, re-arm above 30.
- Reboot the phone and verify `BootReceiver` restarts the watcher without opening the app.
- Verify an auto-started session is visible in the app, notification and summary, and that ending it restores settings.
- Prompt lifecycle: no orphan overlay after Home, screen off or service reconnect; prompt stays until the user chooses or leaves the app.
- Add unit/static checks for the fixed behaviour and update Diagnostics wording.
- Update README/AGENTS/test plan with the actual results.

**Exit criteria:**
- All nine phone tests pass on the Itel A673L.
- Reboot test passes.
- No dim screen or stuck overlay after force-stop, End or reboot.
- CI green, docs honest, phone restored.

---

## Stage 2 — Measure and tune

**Goal:** replace guessed thresholds with measured behaviour.

Work:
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
