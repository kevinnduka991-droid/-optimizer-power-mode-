# Battery Optimisation: project backup

Owner: Kevin. Last updated: 17 Dec 2026. Current version: v7.4 (guided setup flow, versionCode 11).

---

## 1. End goal

An Android app ("Optimizer", mode name "Power Mode") that keeps a phone alive for as long as possible, aiming at a 10 hour target.

How it is different from a normal battery saver:
- The user picks up to **6 apps** and turns Power Mode on.
- The phone stays fully usable. Scrolling, home screen, phone calls, messages and the keyboard all work.
- **Any app that is not on the list will not open.** It sends the user back to the home screen.
- On top of that, **auto power control** dims the screen and stops background apps when the battery will not last.
- A backend (Supabase) records sessions and battery readings so the thresholds can be tuned from real data.
- The look is for mass consumers: dark dashboard, lime green and orange, dot matrix and capsule charts.

Honest limit: no app can guarantee 10 hours. The real promise is "make the battery last measurably longer", and the target is the goal the app steers towards.

---

## 2. Where we are now

| Part | Status |
|------|--------|
| Blocker (Accessibility service, 6 app whitelist) | Written, **not yet run on a phone** |
| Auto power control (brightness, screen timeout, stop background apps) | Written, **not yet run on a phone** |
| Diagnostics log inside the app | Written |
| Unit tests for the power-level decisions | Written, **not yet run** |
| Supabase backend (tables, security rules, triggers) | **Built and tested** (12 security checks + retry test passed) |
| Phone to cloud sync (offline queue, safe retries) | Written, **not yet run on a phone** |
| Anonymous sign-ins | Switched on by Kevin |
| UI v7 in the style of Kevin's reference images | Built, preview published |
| One command setup (`node setup.js`) | Written, patching tested on a mock template |
| Source code backup in Supabase | Done (snapshots `v5`, `v7`, fingerprints checked) |

The biggest gap: **nothing has been run on a real phone yet.** Everything else depends on that.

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
| v7.4 | Guided permission setup, honest limited mode, faster permission refresh, blocker debounce fix. |

How we worked: describe idea, check what Android allows, build, show a preview, Kevin reacts, fix. Skills consulted along the way: xlsx (test plan), frontend-design, think-before-coding, error-handling-as-design, security-discipline, performance-and-scaling, observability-by-default, testing-with-discernment, audit, data-modeling-discipline, migration-safety, auth-and-authorization, query-discipline, idempotency-and-side-effects.

Other deliverables: `optimizer-test-plan.xlsx` (8 on-phone tests, setup steps, troubleshooting, a 10 hour drain log), interactive UI preview page.

---

## 4. Issues faced and how they were fixed

| # | Issue | Fix |
|---|-------|-----|
| 1 | The shared chat link could not be read (empty page). | Worked from Kevin's own description of the idea. |
| 2 | "There isn't any preview, it's empty." A zip of native Android code cannot render in chat. | Published an interactive phone-frame preview page. Now every version ships with zip + preview. |
| 3 | App limit: I assumed 3 apps, the real limit is 6. | Limit enforced in the UI, in the native module and in the database. |
| 4 | First design was plain, then a later one was generic. | Rebuilt from Kevin's reference images (v7), with the dot matrix meaning real time. |
| 5 | Failures were swallowed silently (`runCatching`). | Every failure now goes through `Diag.guard` and is logged. Logs hold counts only, never app names. |
| 6 | No way to see what happens on the phone. | Diagnostics screen and a "Send this log to the developer" button. |
| 7 | Power-level logic was hard to test. | Moved into pure functions (`PowerPolicy.kt`) with unit tests. |
| 8 | Rules could be broken from the app side (second session, 7 apps, reopening a closed session). | Enforced in the database with constraints and triggers. |
| 9 | Supabase had a helper function (`rls_auto_enable`) callable from the public API. | Revoked public execute. The safety net itself still works. |
| 10 | A session left behind by a killed app would block the next upload. | New status `abandoned`. The client closes the stale one, then retries. |
| 11 | Phones retry over bad networks, which could create duplicate rows. | Client-made ids, "ignore duplicates" upserts, an offline queue. Verified with a test. |
| 12 | Too many manual setup steps. | `setup.js` does project creation, libraries, patching and phone setup automatically. |
| 13 | Switching on anonymous sign-ins is not possible with the tools I have. | Kevin switched it on in the dashboard (the only truly manual step). |
| 14 | Re-typing 16 source files into the database risks typos. | SHA-256 fingerprints computed locally and compared with the stored copies. All matched. |

Platform limits we accepted:
- **Android only.** iOS does not allow one app to block others.
- Normal apps cannot change refresh rate, Wi-Fi, mobile data, Bluetooth or the system Battery Saver, so we do not touch them.
- Stopping background apps only works on cached processes. They can restart.
- Google Play restricts Accessibility apps.

---

## 5. What is still unverified (be honest about these)

1. The code has never been compiled or run on a phone. Expect a few small compile fixes.
2. The Kotlin unit tests have not been run.
3. Thresholds (brightness values, level cut-offs) are first guesses. Real drain data is needed.
4. Phone-to-Supabase upload has not run end to end yet.
5. Behaviour on phones with aggressive battery managers is unknown.

---

## 6. Where everything lives

- **Supabase project:** "Battery Optimisation App". Tables: `devices`, `sessions`, `battery_samples`, `diagnostic_logs`, `profiles`, and the private `source_snapshots` / `source_files` (open to nobody except the project owner).
- **Source backup:** `source_files` under snapshot `v7` (latest, 16 files) and `v5`.
- **App config:** `src/config.ts` holds the project URL and the publishable key (safe in the app; the database rules are the real protection).
- **Run it:** unzip, open a terminal in the folder, `node setup.js` (phone plugged in with USB debugging on).

---

## 7. How to make this a huge success

### Step 1: prove it works (this decides everything)
- Run the 8 tests in the spreadsheet on a real phone. Send the Diagnostics log.
- Do one full 10 hour run, then measure **the same phone without Power Mode** under similar use. The difference is your product.
- Publish **measured** results ("X% longer on a Tecno / Infinix / Samsung phone") instead of promising hours. A claim you can show beats a claim you can only make.

### Step 2: make it reliable on the phones people really own
- Test on the 5 most common phone brands in your market. Battery managers on some brands kill background services, so list the fix per brand inside the app (a short guided screen).
- Add a crash reporter and use the `battery_samples` table to see which phones drain faster than expected.

### Step 3: make it effortless for ordinary people
- First run in 3 screens: what it does, switch on the blocker, pick apps. No jargon.
- One tap start: home screen shortcut, quick settings tile, and **auto start when the battery drops to a level the user chooses** (for example 20%). This is the feature people will actually feel.
- Presets people understand: "Outage", "Commute", "Night". Each is a saved app list and duration.
- A notification when a session ends, with the result ("You got 10h 10m from 80%").
- A share card of that result. This is cheap marketing.

### Step 4: get to a beta before you build more
- Recruit 20 to 50 real users (friends, campus groups, WhatsApp communities, people in places where power cuts are common). Watch the data in Supabase, ask what confused them, fix that first.
- Track four numbers: how many start a second session, how many still use it after 7 days, average battery gained, crash-free sessions.

### Step 5: plan for the distribution risk now
- Google Play requires a justification for Accessibility use. Prepare a short demo video and a plain explanation ("blocks apps the user chose to block, reads no screen content").
- Keep a Plan B: a direct APK download from your own site, and other Android stores. Do not build the business on a single store decision.
- Write a privacy policy and add a "delete my data" button. The database already minimises what it keeps (counts, never app names).

### Step 6: money, without hurting trust
- No ads. A battery app that wastes battery with ads loses on its own promise.
- Free: Power Mode with a small number of presets. Paid: auto start, unlimited presets, history and insights, strict mode (a later Device Owner option). Price it in a way your market can pay (a low one-time or a small monthly price).

### Step 7: grow the product's brain
- Use real drain curves to replace guessed thresholds with a tuned model, and send updated settings remotely so you do not need an app update for every tweak.
- Later options: a strict mode that truly locks other apps (Device Owner), usage insights ("this app cost you 18%"), and the hardware reserve battery idea as a separate product line.

### Suggested order
1. Device test and fixes.
2. Real drain data, tune thresholds.
3. Onboarding, auto start, session summary.
4. Small beta, then fix what they struggle with.
5. Play Store closed testing with the Accessibility justification, in parallel with the direct APK.
6. Pricing and launch.

---

## 8. Immediate next actions
1. Run `node setup.js` with the phone connected.
2. Work through the test plan spreadsheet. Note Pass/Fail.
3. Tap Diagnostics, then "Send this log to the developer". Claude reads it from Supabase and fixes what broke.
