# QuickRecharge / Power Mode — Website README

Last updated: 29 Dec 2026. Version described: **v8.1 (code 13)**.

**Live pre-launch preview (updated 29 Dec 2026):** **https://quickreecharge.com**
(`www.quickreecharge.com` redirects to the apex; the old
https://quickrecharge-app.netlify.app still serves the same deploy). Source is
the `website/` folder (static HTML/CSS/JS) plus the single-file Netlify Function
`website-functions/support-chat.js`, deployed to the dedicated Netlify site
`quickrecharge-app` (id `f414873d-48cf-4220-8340-80e618d40a33`, not the
`quickrecharge-license` backend) with `python3 tools/deploy-website.py`. The
latest deploy is `6b337cec0960461aae04238b` (29 Dec 2026, honest headline and
measured 10-hour result with limits; OG card cache-busted `?v=20261229`). The custom domain
`quickreecharge.com` (bought on Spaceship, 24 Dec 2026) is attached to that
site with `www.quickreecharge.com` as an alias; DNS is managed at Spaceship
(`A @ 75.2.60.5`, `CNAME www quickrecharge-app.netlify.app`, TTL 3600) and
Netlify holds a Let's Encrypt certificate for both names (valid to 25 Mar
2027). Canonical, Open Graph and Twitter URLs point to
`https://quickreecharge.com/`. Live checks:
`python3 tools/verify-website-live.py --check-chat` (pages, security headers,
canonical URLs, asset hashes, www/HTTP redirects, chat validation + one real AI
reply) passed all checks on 25 and 26 Dec 2026 (26 Dec re-check after the no-Wi-Fi 30% visual fix) and again on 29 Dec 2026 after the measured-result/OG update.

Customer service is live on every page: a floating launcher opens an accessible
chat panel with a 24/7 AI assistant (`/api/support-chat` -> Netlify Function),
quick suggested questions, a built-in FAQ fallback, and **Message a human** via
a hidden Netlify Forms sink (`quickreecharge-support`, also in every page's
footer). Form submissions are stored in the Netlify dashboard and an email
notification hook notifies the site owner (address not stored in the repo).
The function prefers Netlify AI Gateway's injected `OPENAI_BASE_URL` /
`OPENAI_API_KEY` or `NETLIFY_AI_GATEWAY_*` when present; because this free-plan
account's production deploys are currently blocked by a Netlify credit notice
(and the site runs from a published draft deploy), it uses the keyless public
Kilo AI Gateway route to Upstage's Solar Mini model (`upstage/solar-mini-4-5-free`)
automatically, with `SUPPORT_CHAT_MODEL` / `SUPPORT_CHAT_FALLBACK_*` overrides.
No API key is stored in the repo or browser. `privacy.html` discloses the AI
provider, Netlify Forms and rate limiting; `terms.html` notes AI replies are
automated and may be wrong.

`config.js` keeps `playStoreUrl` and `supportEmail` empty until a real Google
Play listing and support contact exist; the site shows the honest,
non-clickable "Launching soon on Google Play" pill, `noindex, nofollow` plus a
`robots.txt` Disallow while pre-launch, a strict CSP in `_headers` allowing
only same-origin connections/forms, self-hosted Inter (SIL OFL, licence in
`assets/fonts/OFL.txt`), real Setup / strict prompt screenshots from the Itel
A673L with status bars replaced by a generic `10:30` clock / signal /
lime `30%` battery (no Wi-Fi icon; image URLs carry `?v=20261226` to
bust the old cached 45% asset), and a regenerated 1200×630 `assets/og.png` with the
honest headline **"Make your battery last longer."** (cache-busted with
`?v=20261229` after the measured-result update). The site publishes the first
matched 10-hour result with method and limits: **14.9% lower average current
draw vs Power Mode off (236.5 vs 277.9 mA), 16.5% lower charge-counter drain
(234.5 vs 281.0 mA), 53% vs 44% remaining after 10 hours; projected ~3.2–3.5
extra hours in that screen-on scenario — not 10 extra hours; one phone, one
pair.** The FAQ and device copy are
Android-wide (built for Android 8.0+ across major brands, with per-brand
Keep it alive guides; own end-to-end testing still disclosed as Itel A673L /
Android 15 only). Still open: public support email, `PLAY_STORE_URL` once the
listing exists, inbox confirmation of the email hook, repeat A/B pairs and
real-use/multi-brand tests, more real screenshots (Active, Privacy & data,
Keep it alive, Diagnostics), and the Android minimum-version question: this blueprint says
"Android 8.0+" while `android/build.gradle` sets `minSdkVersion = 24` (API 24
is Android 7.0) — confirm which minimum to publish. (The free Netlify tier
still injects its HUD script, which the strict CSP blocks and logs in devtools;
no visual break.)

This file is the blueprint and copy deck for the public marketing website. The
website is an **advertiser / download funnel**, not a web version of the app:
its one job is to explain what Power Mode does and send Android visitors to
the Google Play listing. It is written in the spirit of Spotify's marketing
site — product story, strong visuals, clear download buttons, legal links —
not the Spotify web player.

---

## 1. Hard truth before building or publishing the site

These are facts about the product today. Do not design around them as if they
were solved.

1. **Android only. There is no Apple App Store listing.** iOS does not allow one
   app to detect another app's launch or present an Allow / Keep optimised
   prompt over it. There is no iOS project and none is planned. Do not show a
   fake "Download on the App Store" button, an iPhone mockup, or "coming soon
   to iOS".
2. **The Google Play listing does not exist yet.** Release builds are still
   deliberately locked on the paywall because no payment provider is
   connected. There is also no upload keystore, no Android App Bundle (AAB)
   pipeline, and the application id `com.optimizer` is a placeholder that
   probably has to change before its first Play upload (it cannot be changed
   after publishing). The site must use a single `PLAY_STORE_URL` placeholder
   and show an honest "Launching soon on Google Play" state until a real
   listing URL exists. Never ship a dead Play Store button.
3. **No Apple Store upload today.** See item 1. Only a Google Play upload is
   possible for this product.
4. **No promised "10 hours".** The product target is ten hours, and the copy
   must say that no app can guarantee it. Publish only a measured result from
   a completed A/B drain test, with the phone model, Android version and test
   method attached. The partial 18 December 2026 runs are in `README.md`; they
   are a start, not a finished marketing claim.
5. **One-time paid app, no ads, no accounts, no subscriptions.** Until Play
   Billing (or another provider) is wired and tested, nothing can be purchased
   and the website must not take payment. Do not invent a price; use "one-time
   purchase, price shown on Google Play" once the listing is live.
6. **Privacy story is real; keep the site consistent with it.** The app stores
   and transmits counts and event names only — never app names, screen content,
   keystrokes or locations. Do not add advertising trackers, session replay or
   third-party analytics pixels to the site. The app has no accounts and no
   ads; the site should not imply otherwise.
7. **Only claims we can back.** The only phone the app has been exercised on
   end-to-end is the **Itel A673L / Android 15**. Do not print "works on
   Samsung / Xiaomi / iPhone" or invented customer quotes, ratings or awards.
   Say "built for Android 8.0+" and "tested on Itel A673L / Android 15" until
   more devices are tested.

---

## 2. Brand and visual direction

Reuse the app's visual identity so the site feels like the same product.

| Token | Value | Use |
|---|---|---|
| Background | `#070907` | Page background |
| Surface | `#10130F` / `#171B15` | Cards and panels |
| Lime | `#C9FF3D` | Primary CTA, highlights, active state |
| Orange | `#FF6B2C` | Warnings, secondary accents, "Keep optimised" |
| Text | `#F1F5E9` | Headlines and body |
| Muted | `#858D7C` | Supporting copy and footer |

- **Motifs:** 30-dot matrix (one dot per 20 minutes on a 10-hour target),
  capsule charts, battery dial, monospace micro-labels (for example
  `30% AUTO-START`, `30 MIN RECENT WINDOW`, `10 H TARGET`).
- **Tone:** calm, plain-spoken, honest. Short sentences. No hype, no fake
  urgency, no "10x your battery".
- **Logo / app icon:** the app's current launcher icon and the working name
  The final app name is **QuickRecharge**; the icon and package id are still placeholders.
  Keep name and icon in one place in the site code so they can be swapped.
- **Imagery:** real screenshots of the app on a phone. Capture fresh assets
  from the Itel A673L for Setup, the unused-app prompt, Active session
  (showing `TRIMMING` / `NORMAL` truthfully), Privacy & data, Keep it alive and
  Diagnostics. Do not mock up statistics that the app has not produced.

---

## 3. Page structure and copy

A single responsive landing page plus a privacy page and a support/FAQ section
is enough. Keep navigation short: **How it works · Privacy · Help · Download**.

### 3.1 Header

- Left: QuickRecharge logo + name.
- Centre/right links: `How it works`, `Privacy`, `Help`, `Get the app`.
- On mobile: logo + one lime `Get the app` button.
- Primary button scrolls to the download section or opens `PLAY_STORE_URL`
  when it is configured.

### 3.2 Hero

**Eyebrow:** `ANDROID APP · POWER MODE`

**Headline:** `Make your battery last longer.`
(Previously `Make your battery last 10 hours longer.`; removed after the first
valid matched 10-hour pair measured ~3.2–3.5 h projected gain, not 10 h.)

**Subhead:**
> QuickRecharge's Power Mode keeps the phone alive without turning it into a brick.
> Safe mode works with no accessibility service: automatic power control dims
> the screen and trims background work when the battery needs it. Optional
> strict mode adds a prompt before apps unused for 30 minutes open.

**Primary CTA:** Google Play badge/button — `Get it on Google Play`
**Under CTA:** `Android 8.0+ · One-time purchase · No ads, no accounts`
**Secondary CTA:** `See how it works` (anchor to section below)

**Hero visual:** one phone showing the Setup screen with the 30-dot matrix and
`96% / 30% / 10H` plan, with the lime and orange accents against the dark
background.
**Small honesty line below the fold:** `Targets 10 hours. No app can guarantee
a number of hours — we measure and publish what the battery actually does.`

> Pre-launch state: replace the Play button with a non-clickable
> `Launching soon on Google Play` pill and keep an email/updates path optional.
> Do not collect emails in this version unless a real privacy note is added.

### 3.3 Section — "Every app. Only what you use."

Three cards with icons/screenshots:

1. **30-minute recent window**
   > Open an app and it stays free for the next 30 minutes. Opening it again
   > refreshes the window. No allow list and no six-app cap — Power Mode governs
   > every launchable app on the phone.
2. **Safe mode first, strict prompts optional**
   > Safe mode is the default and needs no accessibility: screen control,
   > 30% auto-start and cached-app trimming work on their own. If you turn on
   > optional strict mode and grant accessibility, an app unused for 30 minutes
   > shows a full-screen Allow for 30 min / Keep optimised prompt; prompts can be
   > paused for 30 minutes. Calls, messages, the keyboard, Settings, the home
   > screen and system dialogs always stay usable.
3. **Starts itself at 30%**
   > Set it up once. When the battery reaches exactly 30%, unplugged, Power Mode
   > starts on its own. Above 30% it never starts. While charging it waits.
   > Ending manually at or below 30% pauses auto-start until the phone is
   > charged above 30%.

### 3.4 Section — "What Power Mode does to save battery"

Split layout: screenshot of Active screen on one side, copy on the other.

> **Auto power control**
> When the battery will not last, Power Mode lowers brightness (never below
> what the phone needs and never brighter than your own setting), shortens the
> screen timeout and trims cached background apps. Your own settings come back
> when the session ends, the charger is plugged in or you tap End.
>
> **Truthful status**
> The active screen shows the values actually on the phone — brightness,
> timeout and whether trimming is active — instead of pretending a target was
> applied.
>
> **Clear session summary**
> Duration, start and end level, recent-app and blocked counts. A session that
> started automatically is labelled at 30%.

### 3.5 Section — "Built to be trusted"

Four short proof points:

- **Counts only, never app names.** Diagnostics and optional cloud sync carry
  event names, battery levels and counts. The recent-use list stays inside the
  app's private storage on the phone.
- **Safe by default, accessibility optional.** Safe mode requires no Android
  accessibility service. Only if you turn on optional strict app blocking is the
  service used, configured not to retrieve window content, to check which app
  came to the front and show the Allow / Keep prompt when Power Mode is active.
- **Delete my data.** One button stops Power Mode, restores your display
  settings, deletes stored data and pauses the watcher. Purchase entitlement is
  kept because it is proof of payment, not personal data.
- **Crash reports are opt-in.** Off by default. Turning them on shares the crash
  type and count only; stack traces stay on the phone.

**Link:** `Read the privacy policy →`

### 3.6 Section — "Does it really last 10 hours?"

Be explicit and visual:

> Ten hours is the target we design and tune for — not a guarantee. Phone
> batteries, signal strength, screen brightness and the apps you use all change
> the result. We run the same phone under the same conditions with Power Mode
> off and on, record the real drain data, and publish measured results with the
> method.
>
> **Tested device:** Itel A673L · Android 15.
> More phones are still to be tested.

The live page now carries the first matched 10-hour result under this section:
**Itel A673L / Android 15, 28–29 Dec 2026 — Power Mode cut average current draw
14.9% (236.5 vs 277.9 mA) and charge-counter drain 16.5% (234.5 vs 281.0 mA);
the phone ended at 53% vs 44%. That projects about 3.2–3.5 extra hours in this
screen-on scenario — not 10 extra hours, and not proof for every phone or
workload. One pair only; more pairs, other phones and real-use tests are still
needed.** The method line stays explicit that it was one phone, one matched pair,
Power Mode off vs on, 10 hours, screen-on wake-lock scenario; voltage/temp were
frozen under the battery mock for most of Run B and the SAVER brightness drop
did not apply until 61% (documented in `measurements/2026-12-28/README.md`).
Never turn an 18-minute partial run into a headline claim or present the
single pair as a 10-hour increase.

### 3.7 Section — "Works where Android lets it"

> Power Mode's safe mode uses screen-control permission, a foreground
> notification and Android's battery exemption; it needs no accessibility
> service. Optional strict app blocking adds Android accessibility with a
> warning and can be paused for 30 minutes from the notification, Quick Settings
> tile or app. Android does not let a normal app toggle system Battery Saver, so
> QuickRecharge shows its state and opens the system settings screen. Some phone
> makers add aggressive battery managers that stop background services. The app
> includes a per-brand Keep it alive guide and a watcher health check with a
> Restart watcher button for Itel/Tecno/Infinix, Xiaomi/Redmi/POCO, Samsung,
> Oppo/Realme/OnePlus, Vivo/iQOO, Huawei/Honor and stock Android.
> Battery optimisations from Android itself are honest limits.

### 3.8 Section — Pricing / availability

> **One-time purchase. No account. No ads. No subscription.**
> QuickRecharge is planned as a single paid download. There are no user accounts,
> no advertising and no recurring charge. Google Play will show the price for
> your country.
>
> **Availability:** Android 8.0+ via Google Play. Not available on iPhone or
> the App Store — iOS does not allow apps to prompt for another app's launch.

Do not put a fabricated Buy button or price until Play Billing / the store
listing is live. A `Get it on Google Play` placeholder plus this note is enough.

### 3.9 FAQ

- **Is there an iPhone version?**
  No. iOS does not let one app detect or interrupt another app's launch, which
  is what the 30-minute window and unused-app prompt rely on. QuickRecharge is
  Android only; there is no Apple App Store listing.
- **Does it guarantee my phone will last 10 hours?**
  No. Ten hours is the target, not a guarantee. In our first matched 10-hour
  A/B test on an Itel A673L (28–29 Dec 2026), Power Mode cut average current
  draw 14.9% versus Power Mode off, projecting about 3.2–3.5 extra hours in that
  screen-on scenario — not 10 extra hours. One pair on one phone is not a
  promise for every phone or workload; we publish measured results with method
  and limits.
- **Does Power Mode block my calls, messages or keyboard?**
  No. The dialer, SMS, keyboard, Settings, home screen, system dialogs and
  permission prompts are always allowed.
- **Do I need to choose which apps to protect?**
  No. There is no allow list and no six-app cap. Safe mode does not intercept
  app launches at all. Optional strict mode looks at what you opened in the last
  30 minutes; anything else asks first, and strict mode can be turned off or
  paused for 30 minutes anytime.
- **What does the app store about me?**
  Counts and event names only — never app names, screen content, keystrokes or
  locations. No accounts, no ads, no third-party analytics. The privacy policy
  explains everything stored on the phone.
- **Which phones are supported?**
  Built for Android phones running Android 8.0 or newer, across all major
  brands. Per-brand Keep it alive guides are built in for Samsung, Xiaomi,
  Redmi, POCO, Tecno, Infinix, Itel, Oppo, Realme, OnePlus, Vivo, iQOO, Huawei,
  Honor and stock Android. Our own end-to-end testing so far is on the Itel
  A673L / Android 15; other brands are not yet tested by us.
- **How much does it cost?**
  One-time purchase, shown on Google Play when the listing is live. No
  subscription, no account, no ads.
- **When can I download it?**
  The Google Play listing is not live yet. The site will point to it as soon as
  the release build passes the launch checklist.

### 3.10 Footer

- Columns: Product (How it works, Privacy, Help/FAQ), Legal (Privacy policy,
  Terms of use, Contact), Download (Google Play link/placeholder, Android only
  note).
- Small print: `QuickRecharge / Power Mode is an independent Android app. Google
  Play and the Google Play logo are trademarks of Google LLC. Android is a
  trademark of Google LLC. Apple and App Store are trademarks of Apple Inc.;
  QuickRecharge is not available on iOS.`
- Copyright year and version. No fake social proof, no newsletter form unless a
  real policy and storage exist.

### 3.11 Customer service widget

- A floating **Customer service** launcher appears on the landing, privacy and
  terms pages; footer and FAQ "Customer service" / "Message a human" triggers
  open the same panel.
- **AI chat:** sends recent turns to same-origin `/api/support-chat`, answered
  24/7 by the AI assistant. The function keeps the system prompt tied to
  documented QuickRecharge facts (Android only, safe mode default, exact 30%
  auto-start, honest 10-hour target, no invented prices). If the provider is
  unreachable, the browser shows built-in quick answers for common questions
  and points to the human form.
- **Message a human:** name (optional), email and message post to Netlify
  Forms `quickreecharge-support`; Netlify stores the submission and emails the
  site owner via the `submission_created` hook. The form says email is used
  only to reply and links the privacy policy. Honeypot field included.
- **Abuse limits:** same-origin POST only, 20 kB body cap, max 10 turns /
  1,500 chars per turn, 15 requests per 5 minutes per IP in function memory,
  strict CSP (`connect-src 'self'; form-action 'self'`), and a short provider
  timeout. No transcript is stored by the function.
- **Disclosure:** privacy and terms describe the external AI provider
  (currently Kilo AI Gateway / Upstage; Netlify AI Gateway if configured),
  Netlify Forms, rate limiting, and that AI replies are automated and may be
  wrong. This must stay true if the provider changes.

---

## 4. Store-listing copy (draft for Google Play Console)

The final app name is **QuickRecharge**; the package id `com.optimizer` is still a placeholder.

**App name (30 chars max):**
`QuickRecharge — Power Mode`

**Short description (80 chars max):**
`Make your battery last longer. No allow list. No accounts, no ads.`

**Full description (draft):**

> **Power Mode keeps your Android phone alive for longer — without turning it
> into a brick.**
>
> **Every app. Only what you use.**
> There is no allow list and no six-app cap. Safe mode works with no
> accessibility service: screen control, 30% auto-start and cached-app trimming
> run on their own, and apps open freely. Optional strict mode adds Android
> accessibility and a simple Allow for 30 min / Keep optimised prompt for apps
> not used in the last 30 minutes; prompts can be paused for 30 minutes anytime.
> Calls, messages, the keyboard, Settings, the home screen and system dialogs
> always stay usable.
>
> **Starts itself at 30%**
> Set it up once. When the battery reaches 30% (unplugged), Power Mode starts on
> its own. It never starts above 30%, waits while charging, and respects a
> manual End at or below 30% until the battery is charged above 30%. You can
> always start it manually.
>
> **Automatic power control**
> When the battery will not last, Power Mode lowers brightness (never brighter
> than your own setting), shortens the screen timeout and trims unused cached
> background apps. Your original settings return when you end the session or
> plug in the charger.
>
> **Private by design**
> Counts and event names only — never app names, screen content, keystrokes or
> locations. No accounts, no ads, no third-party trackers. Review everything
> stored on your phone and delete it in one tap.
>
> **Honest promise**
> Ten hours is the target, not a guarantee. We measure real battery drain and
> publish results with the test method. Individual results depend on your phone,
> signal and usage.
>
> **Permissions explained**
> Safe mode needs no accessibility service. Modify system settings: changes and
> restores brightness and screen timeout. Battery optimisation exemption and
> notifications: keep the 30% watcher and active session running. Optional
> strict app blocking only: Accessibility service checks which app came to the
> front and shows the Allow / Keep optimised prompt; it reads no screen content
> or keystrokes and can be paused 30 minutes at a time. System Battery Saver is
> only read and opened in Android settings, never toggled silently. Internet:
> optional counts-only sync when a project is configured; the app works
> offline.
>
> **Android 8.0 and newer. One-time purchase. No subscription.**

**Data safety answers (from `PRIVACY.md`):**

- No personal data collected by the developer unless cloud sync is configured;
  when configured, anonymous auth id, device brand/model/Android version,
  session timings/battery levels, battery samples, diagnostic event names and
  counts.
- No app names, no screen content, no keystrokes, no location, no contacts, no
  photos, no call logs/SMS content.
- Data is encrypted in transit (HTTPS) when sync is configured; users can
  delete their data in the app.
- Crash reports: optional opt-in; only crash class/count leaves the phone.

**Accessibility declaration (plain summary to prepare with demo video):**

> QuickRecharge's safe mode never requires or uses Accessibility. Only if the
> user explicitly turns on optional Strict app blocking does QuickRecharge use
> Android's Accessibility service to detect when a launchable app comes to the
> foreground during an active Power Mode session and to show a full-screen
> Allow for 30 min / Keep optimised window over apps not opened in the last 30
> minutes. It is configured with `canRetrieveWindowContent=false` and does not
> read screen text, keystrokes, passwords or content. Choosing Allow opens the
> app and records a 30-minute window; Keep optimised returns Home. Users can
> turn strict mode off or pause prompts for 30 minutes from the notification,
> Quick Settings tile or app. Calls, messages, keyboard, Settings, the launcher
> and system dialogs are never intercepted.

---

## 5. Before the site can go live — launch checklist

Today (18 Dec 2026) the site can be built against the copy above with the Play
link disabled. A real public download link requires all of these:

### Product / store
- [ ] Final app name and launcher icon chosen.
- [ ] Unique application id chosen (cannot change after first Play upload).
- [ ] Real release keystore generated and stored safely; release signing configured.
- [ ] Android App Bundle (`.aab`) built for release, plus Play Console developer
      account access. `optimizer-release-apk-standalone` today is debug-signed
      and is not a store upload artifact.
- [ ] Payment provider connected (Google Play Billing one-time non-consumable or
      backend-verified direct purchase), paywall wired to real entitlement, and
      purchase / restore / reinstall tested. Until then release builds stay
      locked for every ordinary user.
- [ ] Hosted privacy policy URL (this `PRIVACY.md`) and support contact/email.
- [ ] Google Play listing: screenshots, 512×512 icon, 1024×500 feature graphic,
      short/full description, category, content rating, Data safety form,
      Accessibility declaration and demo video.
- [ ] If the Play Console account is a new personal account, check Google's
      current closed-testing requirement (testers and days) before expecting
      production release on the same day.
- [ ] Test the release build on a clean phone after payment wiring: it must not
      remain stuck on the paywall and must not unlock without a verified
      entitlement.

### Website
- [x] Custom domain `https://quickreecharge.com` attached to Netlify with HTTPS
      (Let's Encrypt, apex + www), canonical/OG URLs updated; verified 25 Dec
      2026 with `python3 tools/verify-website-live.py`.
- [ ] `PLAY_STORE_URL` filled with the real listing URL (currently placeholder).
- [ ] No App Store button, no iPhone claims, no "web app" sign-in.
- [x] Privacy policy page live at https://quickreecharge.com/privacy.html (use
      this URL in Play Console).
- [x] Real Setup and strict-prompt screenshots from the Itel A673L, compressed
      to WebP with generic `10:30` / `30%` status bars and no Wi-Fi icon; no invented stats.
- [x] Customer-service widget live: AI chat function, quick answers, built-in
      fallback and Netlify Forms `quickreecharge-support` with email hook.
      Live verifier (`--check-chat`) passed 25–29 Dec 2026 (29 Dec after the measured-result deploy `6b337cec0960461aae04238b`); a test form submission
      was stored then deleted; manual inbox confirmation is still open.
- [ ] Mobile layout checked at 360 px wide and on a desktop; buttons have visible
      focus states; `prefers-reduced-motion` respected for any dot-matrix motion.
      (390 px mobile and desktop were checked for the support widget.)
- [x] No third-party ad/analytics pixels; AI chat provider and Netlify Forms
      are disclosed in `privacy.html`; strict CSP with same-origin connect/form.
- [x] Social/OG preview image (1200×630, generic 30% setup phone + headline) and
      title/description metadata live.
- [x] Measured battery result published with method and limits after the first
      completed matched 10-hour A/B pair (one Itel A673L / Android 15 pair,
      14.9% lower mean current draw, ~3.2–3.5 h projected gain in that
      screen-on scenario — not 10 h; repeat pairs/real-use/multi-brand tests
      still open). No unqualified "10 hours longer" claim remains.

---

## 6. Suggested technical shape

- Static HTML/CSS/JS deployed to Netlify, plus one Netlify Function
  (`website-functions/support-chat.js`) for same-origin AI chat and Netlify
  Forms for human contact. No login, no database, no analytics scripts.
- Keep one config block with `PLAY_STORE_URL`, final app name, support email and
  privacy-policy path.
- When `PLAY_STORE_URL` is empty, render the honest "Launching soon on Google
  Play" state. Once it is filled, render the Google Play badge/button linking
  in the same tab or a new tab with `rel="noopener"`.
- Add `MobileApplication` JSON-LD once a real listing exists (`operatingSystem:
  Android 8.0+`, `applicationCategory: UtilitiesApplication`, `installUrl`).
- Keep the page fast and lightweight: one HTML page, optimised WebP/AVIF
  screenshots, self-hosted Inter, no ad scripts. Deploy with
  `python3 tools/deploy-website.py` (draft deploy + restore; free-plan accounts
  may block non-draft production deploys) and verify with
  `python3 tools/verify-website-live.py --check-chat`.
