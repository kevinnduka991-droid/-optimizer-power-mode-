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

- Use the **standaloneTest APK** built from the same v8.4 commit (code 16,
  CI run recorded with the results). It is a non-distributed test build with
  the licence bypass and Google test ad unit enabled.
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
- No battery mock. Start commands run `dumpsys battery reset` and refuse a
  connected charger. The phone must be unplugged at 95–100% (aim for 100%).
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
export ADB_SERIAL=192.168.0.149:<port>   # or leave unset for one device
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

## Current status (31 Dec 2026)

- v8.4 exact-30 fix and daily logger are built (commits `4433ad6`, `7b4b208`;
  CI `52883725895` green: 140 static checks, 69 Kotlin tests, 24 backend
  tests, all APKs; tool-hardening commit `8ca4ce9`, CI `52889091811` green;
  source snapshot `v8i`, 149 files, SHA-256 verified 31 Dec 2026; follow-up
  report ms fix + cleanup docs commit `e3f1feb`, CI `52893368256` green,
  backed up as `v8j`, 149 files, id `1c655c48-4c26-45a8-8b61-c1d3cac198e5`,
  SHA-256 verified 31 Dec 2026). Tools are ready.
- **Tooling-only dry run (31 Dec 2026, 04:13–04:15 WAT, NOT evidence):** on
  the v8.4 standaloneTest APK at real 18% unplugged with
  `DAILY_ALLOW_LOW=1` and `DAILY_OUT=/tmp/opencode/daily-tooling`,
  `daily_ab.sh start A9` (mode off, watcher paused, logger on; 3 samples over
  77 s) and `stop A9` pulled CSV/meta/stop and validated (rejected for low
  start/short duration as expected); `start B9` (mode auto, watcher armed)
  and `stop B9` recorded no active session at 18% (another below-30 wait);
  `daily_ab.sh normal` restored `daily_mode=normal watcher_paused=false`. The
  dry run found and fixed a timestamp bug: `DailyLoggerService` writes
  `unix_time` in milliseconds and the report treated it as seconds (a 77 s
  log read as 21.41 h); values above `100_000_000_000` are now normalised to
  seconds, and synthetic 24 h ms and seconds CSVs both validate at 23.9833 h,
  max gap 60 s. Phone-side daily/test files were removed afterwards.
- **No valid daily-use day has been started yet.** The 24% session seen
  earlier during phone use was confirmed manual (`TEST_STATUS startLevel=24`,
  `elapsedMinutes=56`), ended via `TEST_END_SESSION` (`ended level=18`) and
  settings restored (32/0/15000). The phone is now **clean**: standaloneTest
  uninstalled and the v8.4 release APK installed fresh at real 18%,
  unplugged, **no charger connected**, watcher waiting (`Auto-start waiting
  for 30%` / `Battery 18% • waits for 30%`). Daily-use days cannot start
  until a wall charger charges the phone to 100%. The phone must be awake and
  unlocked at start and stop (or have `ADB_SERIAL` set and be woken when the
  script asks).
- Next: plug in a wall charger, charge to 100%, reinstall the v8.4
  standaloneTest APK (CI `52883725895`, SHA-256 `6f0dbc3a…`), re-test the
  exact-30 positive start/charging wait/manual-End re-arm, then run
  A1 → B1 → A2 → B2 and `tools/daily_use_report.py report`.
