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
- Labels: `A1`, `B1`, `A2`, `B2` (one file per day). `A*` arms Power Mode off;
  `B*` arms the normal watcher. Power Mode is set through the test-only
  `TestControlReceiver`, not by the logger.
- Control tool: `tools/daily_ab.sh` (start / status / stop / report / normal).
  Analysis: `tools/daily_use_report.py`.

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
  `AUTO-STARTED AT 30%`). If a B day never reaches 30% or never auto-starts at
  30%, it is a no-treatment day: record it and repeat with a normal-use day
  that reaches 30%.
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

`start` refuses a charger or a start below 95% (unless
`DAILY_ALLOW_LOW=1` is set for a short tooling test only). It records phone
settings, battery state, APK version and watcher state in
`daily_<label>_host_start.txt`.

## Validation (before any day is counted)

`daily_use_report.py validate FILE` checks CSV structure and computes:
- duration and discharge segments (charging rows are reported; **a day with
  mid-run charging is not a clean daily discharge and must be repeated**),
- battery % and charge-counter mAh discharged,
- screen-on hours, unlock count, interactive/off current means,
- discharge-normalized metrics: mAh / discharge hour, % / discharge hour,
  mAh / screen-on hour,
- Power Mode active hours, auto-start rows and first auto-start cap.

A day is valid only when:
1. CSV parses, starts at ≥95%, runs ≥23 h (or ends at ≤10% naturally),
2. no mid-run charging (no charging rows) and no structural errors,
3. Power Mode state matches the arm: A has no active/auto-started rows and no
   Power Mode changes; B auto-starts exactly at 30% (first auto-started row
   `cap == 30`, `start_level == 30`) and stays active until the end (or until
   the battery is empty/stopped), with normal brightness/timeout values,
4. the same phone/build/settings/usage pattern was used as the other days.

Report the **mean of at least two valid days per arm** plus every day's raw
values and the usage measures. Do not claim a general 10-hour guarantee from
this or the wake-lock pair. Real days differ; report screen-on hours, unlocks,
discharge hours and charging segments with the result. If B does not beat A on
the normalized measures, or usage differs too much to tell, say so.

## Current status (31 Dec 2026)

- v8.4 exact-30 fix and daily logger are built; tooling is ready.
- The phone was at ~25–26% unplugged with **no charger connected** when this
  protocol was written, so no daily-use day has been started yet.
- Next: install the v8.4 standaloneTest APK (CI green), short tooling check
  (start/stop status only, not evidence), connect a wall charger, charge to
  100%, then run A1 → B1 → A2 → B2.
