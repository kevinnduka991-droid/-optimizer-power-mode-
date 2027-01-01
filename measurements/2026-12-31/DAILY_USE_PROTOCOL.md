# Realistic daily-use A/B protocol (v8.4)

## Why this test exists

The only matched 10-hour pair so far (29–30 Dec 2026, v8.2) used a
screen-on wake-lock drain logger with manual brightness 220 and hardware
charging disabled. It supports a saving **in that scenario only** and is not
daily-use proof. This protocol measures what a normal owner gets: real battery,
normal screen timeout and brightness, normal sleep/wake, no wake lock, no
battery mock and no forced charging, while the phone is carried and used
normally.

The target is **two valid days per arm** (four days minimum per pair):
- **A** = Power Mode off (no active session, watcher stopped; only the neutral
  test logger runs).
- **B** = normal safe-mode Power Mode: watcher armed, auto-start at **exactly
  30%**, session active until the day ends.

A day that does not follow the controls below is **not** evidence and must be
repeated, never quietly dropped in favour of a better day.

## Build and logging

- Use the **standaloneTest APK** built from the v8.4 code (code 16). The
  current test build is CI run **`52964500376`** (commit `1adafa56850e`,
  SHA-256 `f9d83bd9e2e725aca75ccf7b1676a71ee8a10669ef4fdd8d5df8eb18ab4ed6d5`,
  installed fresh on 1 Jan 2027 08:57 WAT). It is a non-distributed test
  build with the licence bypass and Google test ad unit enabled, and adds
  USB deferred start + `duration_min` auto-stop (see below). Keep the same
  APK for all four days.
- `DailyLoggerService` (standaloneTest only) writes
  `/sdcard/Android/data/com.optimizer/files/daily_<label>_sys.csv`:
  real battery level, charge counter, current, voltage, temperature, plugged /
  charging state, brightness, timeout, interactive state, cumulative
  screen-on ms, unlock count, Power Mode active/auto-started/start level.
  It holds **no wake lock**, does **not** wake the screen and does **not**
  mock the battery.
- Labels: `A1`, `B1`, `A2`, `B2` (one fresh file per day; the script refuses to
  reuse an existing label). `A*` arms Power Mode off; `B*` arms the normal
  watcher. Power Mode is set through the test-only `TestControlReceiver`, not
  by the logger.
- Control tool: `tools/daily_ab.sh` (start / status / stop / report / normal).
  Analysis: `tools/daily_use_report.py`.
- Start and stop briefly open QuickRecharge on the phone (it does not start a
  session) to deliver the test-only control broadcast reliably, then send Home.
  On this Itel/Android 15 build background broadcasts to the app can be dropped
  while another app is in front, and Wi-Fi adb can disappear when the phone
  sleeps. Always set `ADB_SERIAL`; if the phone is asleep at stop, wake and
  unlock it and the script waits/reconnects (default 600 s, override with
  `DAILY_ONLINE_WAIT`). The logger keeps writing its CSV on the phone while adb
  is away.

## Phone and controls (keep identical in both arms)

- Test phone: Itel A673L / Android 15 (or record the exact phone if changed).
- Same APK and Android build for all four days; do not update apps/OS mid-pair.
- Normal settings: manual brightness (currently 32), 15 s screen timeout,
  auto-time on, `stay_on_while_plugged_in=0`, animations normal, Wi-Fi/cellular
  as normal, strict app blocking **off** (safe mode), accessibility off,
  system Battery Saver off. No performance hacks or app freezing.
- **HiOS background setting (required on this phone and recommended to
  users):** the Itel A673L shipping default, Battery Lab → Power Saving
  Management for Apps → QuickRecharge → *Intelligent Management*, places the
  app’s UID cgroup in Transsion’s Hiber freezer whenever QuickRecharge is not
  in the foreground — even while `DailyLoggerService` is a running foreground
  service (observed 31 Dec 2026: `/sys/fs/cgroup/uid_10382/cgroup.freeze=1`,
  logger rows only while the app was briefly foregrounded). That would also
  stop the 30% watcher from running while other apps are in use. For the
  pair, set **Battery Lab → Power Saving Management for Apps → QuickRecharge
  → No Restrictions** and **Phone Master → App Launch → QuickRecharge →
  Allowed**, and keep both unchanged for all four days (A and B). This is the
  normal OEM per-app battery exemption, not a wake lock, mock or forced
  charging; verified on 31 Dec 2026 (cgroup stayed unfrozen and the logger
  wrote its 60 s rows with the launcher in front).
- No battery mock. `start` runs `dumpsys battery reset` and refuses a
  connected charger **unless** `DAILY_USB_DEFERRED=1` is used on this
  shared-Wi-Fi phone: then the logger is armed while plugged (laptop USB or a
  wall charger, with the phone and host on the same Wi-Fi or phone hotspot so TCP adb works) at 95–100% and
  starts writing only after the charger is physically unplugged. The phone
  must be unplugged at 95–100% at the real start (aim for 96–100%). **Do not
  swap chargers after arming**: the logger treats any unplug as the start of
  the day, and reconnecting a charger writes `charging=true` rows that
  invalidate the day.
- Each day starts at 100% unplugged at a similar clock time (aim for 08:00
  local, record actual time). Carry and use the phone normally: calls, messages,
  browsing, music/video, standby and overnight sleep. Do not use a synthetic
  benchmark or hold the screen awake. Do not plug in the charger during the
  day. If you must charge mid-day, stop and discard that day (repeat it).
- Run order: **A1 → B1 → A2 → B2**, one day per run, at least 24 h per run
  unless the battery reaches 10% sooner. Charge normally between days.
- Arm A: Power Mode off. Arm B: normal Power Mode; do **not** start it
  manually. It must auto-start itself at **exactly 30%** (active screen shows
  `AUTO-STARTED AT 30%`; the logger records `auto_started=true` and
  `start_level=30`). If a B day never reaches 30%, never auto-starts at 30%, or
  auto-starts at any other level, it is a no-treatment/invalid day: record it
  and repeat with a normal-use day that reaches 30%.
- End of day: stop the logger, pull and validate the CSV. If a session is
  active, stop ends it normally and restores the user's brightness/timeout.

## Run commands

```bash
export ADB_SERIAL=192.168.0.149:5555   # current shared home Wi-Fi TCP adb (phone .149, host .140); mDNS name adb-152934558S004858; USB serial 152934558S004858 while plugged
# 1. Fully charge, unplug the charger, then arm the day:
tools/daily_ab.sh start A1    # baseline day
# use the phone normally, no charger; check progress:
tools/daily_ab.sh status A1
# 2. After 24 h (or ≤10% battery), stop, pull and validate:
tools/daily_ab.sh stop A1
# Repeat for B1, A2, B2; then summarize all pulled days:
tools/daily_ab.sh report
```

`start` refuses a charger, a start below 95% (unless `DAILY_ALLOW_LOW=1` is
set for a short tooling test only), an already-existing label file, or a
running logger. It records phone settings, battery state, APK version and
watcher state in `daily_<label>_host_start.txt`. `start` also grants
POST_NOTIFICATIONS on the standaloneTest build so the foreground notification
is visible. `stop` stops the logger, ends an active session through the normal
End path (restoring settings), then pulls and validates the files.

### Deferred-start workflow (USB/wall charger + shared Wi-Fi/hotspot TCP adb)

The test Itel and host share a Wi-Fi network (currently home Wi-Fi
`MTN_4G_11A592`: phone `192.168.0.149`, host `192.168.0.140`; earlier the
phone was the laptop's hotspot), and USB or a wall charger can charge the
phone. Builds from CI run `52964500376` (commit
`1adafa56850e`, v8.4 code 16) add two standaloneTest-only options to
`DailyLoggerService`:

- `--ez deferred_start true` (script: `DAILY_USB_DEFERRED=1`): start the
  logger while plugged (USB or wall charger) at **95–100%**. It shows a
  foreground notification “Test day <label> • waiting for charger unplug”,
  writes no CSV yet, and begins the day on the first unplugged reading after
  confirming the charger is gone twice. The first CSV row is therefore
  unplugged. After the command returns, **unplug the charger and wake the
  phone screen once** (no wake lock: in deep sleep the deferred poll may not
  run until the next wake), confirm the first CSV row exists, then use the
  phone normally. Do not reconnect any charger until the run is over — it
  both charges the phone and invalidates the CSV (`attempt4_charged` / `attempt5_usb_plugged` below).
- `--ei duration_min 1440` (script default `DAILY_DURATION_MIN=1440`): the
  logger checks elapsed time on its 60 s handler tick and stops itself after
  24 h, samples one last row and writes `daily_<label>_stop.txt`. Because
  there is no wake lock, the tick (and therefore the auto-stop) runs at the
  next wake after 24 h; the host watcher (`~/.config/quickrecharge/daily_watch.sh`)
  still monitors over TCP adb and stops/pulls/validates at **24 h + 5 min**
  or **≤10% real battery**, without plugging anything in. Do not plug USB in
  to force a stop. For arm B the Power Mode session may still be active after
  the logger stops; once the day is stopped/pulled, a charger may be
  connected for recovery and `stop <label>` ends the session normally,
  restoring settings.
- Command (phone plugged in and ≥95%):
  `DAILY_USB_DEFERRED=1 ADB_SERIAL=192.168.0.149:5555 tools/daily_ab.sh start A1`,
  then **unplug the charger** and wake the phone once; use it normally. Keep
  the host and phone on the same network (currently home Wi-Fi `MTN_4G_11A592`,
  TCP adb `192.168.0.149:5555`; or the phone hotspot) for status/stop;
  unplugging USB removes USB adb and USB tethering, and a wall charger works
  too as long as the shared Wi-Fi/hotspot stays up. The host helper
  `~/.config/quickrecharge/charge_gate_loop.sh` (updated 1 Jan 18:15 with
  mDNS auto-resolution for `adb-152934558S004858` and active-Wi-Fi reconnect)
  polls over TCP, arms the day deferred automatically at ≥96% while charging,
  starts `daily_watch.sh`, and reminds every 10 min until the first CSV row
  exists. After the day ends
  (stop file or ≤10% or host stop), reconnect for charging and
  `tools/daily_ab.sh stop A1` to end any session and pull/validate.
  `daily_use_report.py` still rejects any `charging=true` row, so a failed
  unplug is never counted.
- The script refuses `DAILY_USB_DEFERRED=1` with a short `DAILY_DURATION_MIN`
  (<60 min) as a guard against tooling runs being mistaken for daily arms.

## Validation (before any day is counted)

`daily_use_report.py validate FILE` checks CSV structure and computes:
- duration and discharge segments (charging rows are reported; **a day with
  mid-run charging is not a clean daily discharge and must be repeated**),
- battery % and charge-counter mAh discharged,
- screen-on hours, unlock count, interactive/off current means,
- discharge-normalized metrics: mAh / discharge hour, % / discharge hour,
  mAh / screen-on hour,
- Power Mode active hours, auto-start rows and first auto-start cap/start level.

`daily_use_report.py` marks a day invalid automatically when:
1. the CSV does not parse, starts below 95%, runs less than 23 h without
   ending at ≤10%, or has zero duration / never-moving cap,
2. any charging row appears (mid-run charging — repeat the day),
3. the arm does not match: A has any active or auto-started row; B has no
   auto-started row, any auto-start `start_level` other than 30, or any
   non-auto active row (manual Start is not allowed in B),
4. the same phone/build/settings/usage pattern was not used as the other days
   (checked by hand from the meta/start files and the usage columns).

The first auto-started CSV row can show 30% or 29% simply because the logger
samples once a minute; `start_level == 30` on the auto-started rows is the
recorded proof that Power Mode started at exactly 30%.

Report the **mean of at least two valid days per arm** plus every day's raw
values and the usage measures. Do not claim a general 10-hour guarantee from
this or the wake-lock pair. Real days differ; report screen-on hours, unlocks,
discharge hours and charging segments with the result. If B does not beat A on
the normalized measures, or usage differs too much to tell, say so.

## Primary comparison: 30% → 10% (fixed 1 Jan 2027, before any B day)

Power Mode only acts from 30% down, about 20 of the ~89 points in a day. A 42%
lower drain there would cut the whole-day rate by only about 14%, while two
Power Mode-off runs already differed by about 54% from usage alone (attempt 4
clean part 5.0 %/h, attempt 6 first 5 h 7.7 %/h). Whole-day averages are
therefore secondary. This was decided while A1 attempt 6 was at 60%, before its
30% → 10% stretch or any B day had been recorded.

- **Measure:** charge-counter mAh per hour from the first row at ≤30% to the
  first row at ≤10%. The cut is the same in both arms.
- **Usable day:** passes the validation above, starts the zone at 30%, reaches
  10%, has no charging in the zone and, for B, has Power Mode active for at
  least 95% of it. A day that hits the 24 h auto-stop above 10% can be valid
  but is **not usable** for this comparison.
- **Comparable days:** screen-on share in the zone must be within 15 percentage
  points across all usable days. Otherwise the result is "not comparable".
- **Result:** at least two usable days per arm. If any B day drained as fast as
  any A day, the result is "inconclusive".
- **How to use the phone below 30%:** do roughly the same thing each day, such
  as the same video app for the same length of time, with the phone hotspot
  off. Match whatever A1 turns out to contain; the report shows its screen-on
  share.
- Do not change these rules or thresholds after B1 starts. Two days per arm is
  still a small sample on one phone: report every day, not just the mean.

`daily_use_report.py` prints this as "Primary result" and `validate` includes
it as `low_zone`. It does not change which days count as valid. The unlock
count has read 0 in every run so far, so do not rely on it to match usage.

## Current status (1 Jan 2027 22:00 WAT)

- **Builds / snapshot:** v8.4 exact-30 and daily logger built (commits
  `4433ad6`, `7b4b208`; CI `52883725895` green: 140 static checks, 69 Kotlin
  tests, 24 backend tests, all APKs; tool-hardening commit `8ca4ce9`, CI
  `52889091811` green; report ms fix + cleanup docs commit `e3f1feb`, CI
  `52893368256` green; source snapshot `v8j`, 149 files, id
  `1c655c48-4c26-45a8-8b61-c1d3cac198e5`, SHA-256 verified 31 Dec 2026).
  USB deferred-start + 24 h duration tooling committed as `322b2c077578` /
  `1adafa56850e`; CI `52964500376` green.
- **Installed APK (1 Jan 2027 08:57 WAT):** newer standaloneTest APK from CI
  `52964500376`, SHA-256
  `f9d83bd9e2e725aca75ccf7b1676a71ee8a10669ef4fdd8d5df8eb18ab4ed6d5`,
  v8.4 code 16, `TestControlReceiver` present, deferred-start/duration
  strings confirmed. `POST_NOTIFICATIONS` granted; phone settings verified
  32 / mode 0 / timeout 15000 / `stay_on_while_plugged_in=0` / `auto_time=1`;
  Battery Lab → No Restrictions is set; Phone Master is temporarily
  disabled-user (`enabled=3`) until A1–B2 finish.
- **A1 attempt 6 is running — clean start 15:03:43 WAT at 99% unplugged.**
  **22:00 read-only mid-run check clean: 437 rows by 21:59:44 (438 at
  22:00:44), 99→55%, elapsed 6.93 h, screen-on 4.97 h (322 interactive rows),
  0 unlocks, max gap 93 s (1 gap >90 s, 0 >180 s), charge counter
  4,940,000→2,745,000 µAh; all plugged=0, charging=false, Discharging,
  active=false, auto_started=false; 0 charging rows, 0 active rows, 0 auto
  rows; brightness 32/0/15000; meta `start_cap=99`, no-wakelock no-mock;
  mode off (watcher paused); phone Asleep.** The primary comparison
  (30%→10%) was fixed at 20:51 WAT while A1 attempt 6 was at ~60%, before any
  B day and before A1 entered the zone (A1 was still 55% at 21:59).
  Phone and host are on home Wi-Fi `MTN_4G_11A592` (phone `192.168.0.149`,
  host `192.168.0.140`, hotspot off). Host watcher `qrd-daily-watch` was
  unreachable 17:24–18:07 on the old hotspot serial but the phone logger ran
  clean through the switch; **watcher restarted 18:07:12 WAT (MainPID 184652)**
  on `192.168.0.149:5555` and was active at 22:00 (status updated 22:00:44,
  rows=438, logger=running, stopfile=no; 0 UNREACHABLE entries since 18:07).
  `daily_watch.sh` (backup `daily_watch.sh_pre_1806.bak`) auto-resolves the
  phone via adb mDNS (`adb-152934558S004858 _adb._tcp 192.168.0.149:5555`) and
  reconnects the active Wi-Fi profile if the host link drops. Stop/pull/
  validate target **2 Jan 2027 15:08:39 WAT** (24 h + 5 min; ~17.1 h remaining
  at 22:00) or phone stop file/≤10%; heavy screen use (~6.4 points/h average)
  may reach ≤10% before 24 h, and a valid day may end ≤10%.
  **Leave the phone unplugged and use it normally; keep phone + host on the
  same Wi-Fi (currently MTN_4G_11A592) or hotspot and host awake; never
  reconnect any charger or laptop USB for the full 24 h.**
- **Invalid attempts (all archived in `daily_invalid/`, NOT evidence):**
  - attempt 1 (`attempt1_frozen/`): HiOS Battery Lab *Intelligent Management*
    froze the app cgroup in the background; fixed with No Restrictions.
  - attempt 2 (`attempt2_phonemaster/`): Phone Master lock-screen cleanup
    force-stopped QuickRecharge ~1 s after screen off; fixed for the test by
    temporarily disabling Phone Master.
  - attempt 3 (`attempt3_stale_restart/`): stale logger prefs after the
    force-stop reused old elapsed/screen values; fixed by `pm clear` and
    fresh install.
  - attempt 4 (`attempt4_charged/`): old APK, clean start 31 Dec
    15:38:49 WAT at 98% unplugged (mode off, watcher paused), clean discharge
    98→15% over 16.58 h (834 pre-charge rows, last clean row 1 Jan 08:13:39,
    screen-on 2.4642 h, unlocks 0). Laptop USB was plugged at ~08:15 WAT;
    40 charging rows 08:15:31–08:47:50 (battery 15→25%) contaminated the day.
    Stopped 08:47:50 WAT via `tools/daily_ab.sh stop A1`; total 17.1504 h,
    882 rows; validator invalid: `40 charging row(s): mid-run charging;
    repeat the day` and `duration 17.15 h < 23 h and end cap 25% > 10%`.
  - **attempt 5 (`attempt5_usb_plugged/`):** new deferred APK, armed at 96%
    11:29:41 while on wall charger; clean start 11:31:50 at 96% unplugged
    (mode off, watcher paused); 9 clean rows 11:31:50–11:37:50 (96→95%).
    Phone USB event log shows physical laptop USB connect at 11:38:23 WAT
    (disconnect 11:38:43, reconnect 11:38:44, RNDIS tethering up); first
    charging row 11:38:30 (`plugged=2`, Charging); 168 charging rows through
    13:01:43 stop at 95%; 177 rows, 1.4982 h, validator invalid:
    `168 charging row(s): mid-run charging; repeat the day` and
    `duration 1.50 h < 23 h and end cap 95% > 10%`. Archived with README;
    phone-side files deleted.
- **Tooling-only dry run (31 Dec 04:13–04:15 WAT, NOT evidence):** A9/B9 at
  18% with `DAILY_ALLOW_LOW=1`; validated pull/parse and fixed ms timestamp
  handling in `tools/daily_use_report.py`.
- **Phone state now (1 Jan 22:00 WAT):** Itel A673L / Android 15, **55%
  unplugged Discharging**, phone Asleep, settings 32 / mode 0 / timeout
  15000 / `stay_on_while_plugged_in=0` / `auto_time=1`, keyguard securely
  locked (PIN unknown, headless adb only). Phone is on home Wi-Fi
  `MTN_4G_11A592` (`wlan0 192.168.0.149`, hotspot off); host `wlp1s0` is on
  the same Wi-Fi `192.168.0.140`; TCP adb `192.168.0.149:5555` online without
  USB; mDNS name `adb-152934558S004858`. **No active Power Mode session; A1
  attempt 6 logger running (437 rows by 21:59, live 440 at 22:02:44); 0 valid
  daily days.**
- **Next steps:**
  1. Leave the phone unplugged for the remaining ~17.1 h of the 24 h run; use
     it normally; keep phone + host on the same Wi-Fi (currently
     MTN_4G_11A592) or hotspot and host awake. Never reconnect USB or any
     charger. Host watcher stops/pulls/validates on 2 Jan ~15:08:39 WAT
     (24 h + 5 min) or on phone stop file/≤10%. Do not plug in to force a
     stop; an early end at ≤10% can still validate.
  2. Confirm the validator says `valid: true`; only then count A1. If invalid,
     archive it and repeat A1 with a fresh label.
  3. After a valid A1: recharge to 95–100% with a wall charger (keep phone
     online, Wi-Fi or hotspot), arm B1 deferred with `DAILY_USB_DEFERRED=1
     DAILY_DURATION_MIN=1440`, unplug once, wake screen once; B1 must
     auto-start at exactly 30% (`start_level=30`). Then A2 and B2. Earliest
     honest report ~8 Jan 2027.
  4. After A1–B2: re-enable Phone Master (`pm enable
     com.transsion.phonemaster`), restore/clean phone state, and update the
     Transsion OEM guide in `ResilienceScreen.kt` with Battery Lab No
     Restrictions + Phone Master lock-screen cleanup/recents lock.
- **Historical note:** the earlier 24% manual session (31 Dec 03:15–04:11)
  was confirmed manual (`startLevel=24`, `elapsedMinutes=56`), ended via
  `TEST_END_SESSION` (`ended level=18`) with settings restored
  32/0/15000; it is not a daily day.
