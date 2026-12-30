# 29–30 Dec 2026 matched 10-hour A/B drain — v8.2 low-brightness policy

Third completed **matched ten-hour A/B** on the same Itel A673L / Android 15
with the gated in-app `PowerService` drain logger (15-column CSV, 10-second
rows, screen wake lock, standaloneTest APK, package `com.optimizer`, safe mode,
strict app blocking off). Run A is the valid **27–28 Dec** Power Mode OFF
baseline reused untouched from [`../2026-12-27/`](../2026-12-27/); Run B used
the **v8.2 / versionCode 14** build (commits `cc234d0` + `bb1b57f`, CI run
`52502956414`). Both runs started at physical **100%**, used a **220 manual**
display-brightness baseline, brightness mode 0, screen timeout 15000 ms,
interactive screen on, and hardware charging disabled via
`/sys/devices/platform/charger-manager/tran_aichg_disable_charger=1` with the
framework battery mocked unplugged/Discharging (`dumpsys battery unplug`,
`set status 3`).

v8.2 fixed the two v8.1 control/measurement flaws and lowered the brightness
caps: `BatteryReader` now prefers the live `BATTERY_PROPERTY_CAPACITY`
fuel-gauge percentage when the sticky broadcast is frozen by the battery mock;
`PowerController` reads back each settings write and records
`brightness_apply_failed` / `brightness_mode_apply_failed` /
`timeout_apply_failed` instead of assuming success; the drain CSV records the
real plugged/charging state instead of a hard-coded `false`; and the policy
caps are now **BALANCED 30 / SAVER 15 / CRITICAL 10** (out of 255) instead of
200 / 135 / 80.

## Result in one line

**Power Mode ON v8.2 reduced drain in this matched 10-hour pair: mean
`current_now` draw was 42.2% lower (160.7 vs 277.9 mA), charge-counter endpoint
drain was 44.8% lower (155.0 vs 281.0 mA), and the charge-counter regression
slope was 42.1% lower (167.2 vs 288.7 mA), finishing at 69% vs 44%.** Projected
runtime rises from ~17.99 h to ~31.11 h (**+13.12 h, +73.0%**) by mean current,
from ~17.80 h to ~32.26 h (**+14.47 h, +81.3%**) by charge-counter endpoint, or
from ~17.32 h to ~29.91 h (**+12.59 h, +72.7%**) by regression slope. **In this
one screen-on scenario the projection is more than 10 extra hours, but this is
a single-pair, scenario-specific measurement — not a general guarantee and not
proof for real-world use or other phones.**

## Files

| File | Purpose |
|---|---|
| `drain_B_sys.csv` | Run B raw CSV — 3,596 rows, SHA-256 `d61863696e9457dafcbfde24df7dc07b692b8f10f885e9964ef68a61b5652541` |
| `drain_B_meta`, `drain_B_done` | Run B arm key (`B:36000:1798567585970:8`) / completion (`done duration`) |
| `drain_B_guard.log` | Phone-side guard log — one charger-disable reassert at 19:25:56 WAT, guard timer stop at 05:23:51 WAT |
| `../2026-12-27/drain_A_sys.csv` | Run A baseline raw CSV — 3,597 rows, SHA-256 `fe412e992e5f465d127266bdb9eb8cb50ac97f632a83ba395bdf77fb96514824` (untouched) |
| `../2026-12-27/` | Old v8.0 policy Run B pair preserved separately; not used here |
| `../2026-12-28/` | Earlier v8.1 Run B pair (Run A reused from 27 Dec); not used here |
| `aborted_partial_41pct/` | Operational record of a stopped partial run — **NOT a result** |

## Protocol / validation

- **Run A (Power Mode OFF, reused untouched):** 3,597 rows, 2026-12-27
  20:35:43 → 2026-12-28 06:35:47 WAT, 600.07 min, 100% → 44%. Every row
  `brightness=220`, `policy=off`, `active=false`, `charging=false`,
  `interactive=true`, status `Discharging`.
- **Run B (Power Mode ON, v8.2):** 3,596 rows, 2026-12-29 19:06:38 →
  2026-12-30 05:06:41 WAT, 600.05 min, 100% → 69%. Every row `active=true`,
  `charging=false`, `interactive=true`, status `Discharging`, timeout 15000,
  brightness mode 0, `recent_count=0`. Applied brightness values were **15**
  (1,312 rows) and **30** (2,284 rows). Strict app blocking was off (safe
  mode). Because the phone was secure-locked (PIN), the session was started
  via the standaloneTest-only `TestControlReceiver` (`start` result: `started
  level=100 charging=false`), not a UI tap; the app code and policy are the
  same.
- Both CSVs: max row gap 11 s, **0** gaps >15 s or >30 s, **0** positive
  `current_now` rows, **0** `charge_counter` increases, **0** charging rows.
- `validate_csv` checks pass for A and B:
  - A: `rows=3597 duration=36004s positive_rows=0 counter_increases=0 gaps_gt30s=0 active_true=0 policy_off=3597 charging_true=0`
  - B: `rows=3596 duration=36003s positive_rows=0 counter_increases=0 gaps_gt30s=0 active_true=3596 policy_off=0 charging_true=0`
- Run B's phone-side guard logged one charger-disable reassert at 19:25:56 WAT
  (no charging current; the CSV stayed clean) and then stopped on its 10 h 15 m
  timer at 05:23:51 WAT (see Completion / cleanup below).

## Measured results (`compare_windows.py ../2026-12-27/drain_A_sys.csv drain_B_sys.csv`)

| Metric | Run A — Power Mode OFF | Run B — Power Mode ON (v8.2) |
|---|---:|---:|
| Rows / duration | 3,597 / 600.07 min | 3,596 / 600.05 min |
| Physical capacity | 100% → 44% | 100% → 69% |
| Charge counter | 4,995,000 → 2,185,000 µAh (−2,810 mAh) | 5,000,000 → 3,450,000 µAh (−1,550 mAh) |
| Charge-counter endpoint rate | 281.0 mA | 155.0 mA |
| Charge-counter regression slope | 288.7 mA | 167.2 mA |
| `current_now` mean | −277.9 mA | −160.7 mA |
| `current_now` median | −255.0 mA | −130.0 mA |
| `current_now` min / max | −1001 / −192 mA | −1088 / −76 mA |
| `current_now` SD | 69.2 mA | 88.4 mA |
| Projection from `current_now` @5000 mAh | 17.99 h | 31.11 h |
| Projection from counter endpoint | 17.80 h | 32.26 h |
| Projection from counter regression | 17.32 h | 29.91 h |
| Applied brightness | 220 (all 3,597 rows) | 15: 1,312 rows; 30: 2,284 rows |
| Policy rows | `off` 3,597 | `balanced` 2,278, `saver` 1,318 |
| Active rows | 0 | 3,596 |
| Charging rows | 0 | 0 |

Differences:

- Mean current magnitude: **B draws 117.2 mA less** than A (**42.2% lower**).
- Charge-counter endpoint rate: B is 126.0 mA lower (**44.8% lower**).
- Charge-counter regression slope: B is 121.6 mA lower (**42.1% lower**).
- Capacity drop over the same 10 hours: 56 points in A vs 31 points in B.
- Projected runtime gains: **+13.12 h (+73.0%)** by mean current, **+14.47 h
  (+81.3%)** by counter endpoint, **+12.59 h (+72.7%)** by regression slope.
- All independent measures agree in direction and magnitude: a real measured
  saving in this scenario.

## Run B policy / applied settings timeline

| Clock (WAT) | Rows | Span | CSV policy | Applied brightness | Capacity |
|---|---:|---:|---|---:|---|
| 29 Dec 19:06:38–19:16:21 | 59 | 9.7 min | `saver` | 15 | 100% |
| 29 Dec 19:16:31–30 Dec 01:36:34 | 2,278 | 380.1 min | `balanced` | 30 | 100% → 81% |
| 30 Dec 01:36:44–01:37:34 | 6 | 0.8 min | `saver` | 30 | 80% |
| 30 Dec 01:37:44–05:06:41 | 1,253 | 209.0 min | `saver` | 15 | 80% → 69% |

- The initial ~10 minutes at 100% used SAVER brightness 15 because before 10
  minutes of evidence the projection is `level × 4` = 400 min, which trails
  the 600-min target; after evidence arrived the policy moved to BALANCED 30.
- At 80% the policy switched to `saver` (01:36:44) and **applied brightness
  dropped from 30 to 15 within ~60 s** (six 10-second rows at 30). This
  confirms the v8.1 brightness-application gap is fixed: the live fuel-gauge
  capacity is now visible under the battery mock and the settings write is
  read back. The remaining ~44 min of SAVER had original timeout 15000 ms,
  which Power Mode never lengthens (the policy target was 30000 ms but the
  effective timeout stayed 15000 ms).
- `recent_count=0` in every row, so trimming impact cannot be separated from
  the brightness change; the measured saving is the combined Power Mode effect.

## Completion / cleanup incident (30 Dec 2026)

- The host lost the Wi-Fi adb link at **04:51:53 WAT**. The logger kept
  writing on the phone to its planned 10-hour stop at 05:06:41 WAT, so the CSV
  is complete. The host `wait_done` timed out at **06:10:07 WAT** while adb was
  still offline; the old cleanup path could not reach the phone and the local
  sentinel was left/removed by the exit path.
- The phone-side guard hit its own timer at **05:23:51 WAT** (`guard_stop
  c=3430000`, capacity ~69%), re-enabled hardware charging (`node=0`) and ran
  `dumpsys battery reset` while the app session was still active. No charger
  was physically connected, so the battery did not charge.
- Adb over Wi-Fi returned at **06:23:03 WAT**. The still-running Power Mode
  session was ended via the standaloneTest `TestControlReceiver` at **67%**
  (`ended level=67`); the 69→67 drain happened after the logger had stopped at
  05:06:41 and is outside the 10-hour CSV. The CSV was then pulled and
  validated: 3,596 rows, all `active=true`, no positive current, no
  counter rises, no charging rows, 600.05 min.
- Cleanup performed and verified: drain arm/meta/done/CSV files removed from
  the phone, guard killed, `/sdcard/ui.xml` removed, hardware charger node
  `tran_aichg_disable_charger=0`, `dumpsys battery reset`, device idle unforced,
  original phone settings restored (`brightness=32` manual mode 0,
  `timeout=15000`, lock-screen timeout `null`, `stay_on_while_plugged_in=0`,
  airplane mode off, accessibility off/unbound, strict mode off), screen off,
  no session/overlay. Battery at final check: 63%, discharging, screen asleep
  (no physical charger connected; user needs to reconnect a wall charger).
- The orchestrator `/home/kevin/.config/quickrecharge/drain_ab.sh` was patched
  and backed up (`drain_ab_pre_2026-12-30_resilience.sh.bak`) so a future run
  survives an adb/Wi-Fi outage: `wait_done` extends its deadline by offline
  elapsed time; the phone guard no longer removes `drain_arm` when it stops at
  10 h 15 m or low battery; `finish_completed_run` retries end/cleanup/pull/
  restore across adb outages; resume detects a detached completed A/B CSV;
  and a guard log showing `charging`/`guard_stop` prevents re-arming. The
  local dashboard (`tools/drain-dashboard.py`) now treats the presence of
  completed host files as completion even when the log ends with the old
  timeout message; `/api/status` reports `phase.code=complete`.

## Measurement limitations

- **One matched pair only, with Run A reused untouched from 27–28 Dec.**
  Time of day was close but not identical: A ran 20:35–06:35 WAT, B ran
  19:06–05:06 WAT. Ambient temperature was not controlled.
- **Battery mock froze voltage/temp for the entire Run B** at 4,391,000 µV /
  354 raw; voltage and temperature are not usable for thermal comparison.
  Capacity, charge counter and current came from the live fuel gauge/BatteryManager
  and tracked the real discharge (100→69%).
- **Screen-on wake-lock scenario** at high workload, with display brightness
  set to a 220 manual baseline in both runs. Run B's 15/30 brightness is the
  v8.2 policy working as designed, but the result is a combined policy effect
  (brightness + timeout + trimming), not an isolated brightness measurement.
  Real-world usage, lower brightness, other apps and other phones will differ.
- The session was started via the standaloneTest `TestControlReceiver` because
  the phone was secure-locked, not via a UI tap.
- **Not a general guarantee.** The product must not promise every phone or
  user will last 10 extra hours; publish method, limits and repeat-pair
  evidence before broad claims. Thresholds remain first guesses.
- The 29 Dec 11:53–16:37 partial run at 41% (`aborted_partial_41pct/`) was
  stopped by hand and is **not** a valid result; the 24–25 Dec attempts were
  also invalid/stopped. Neither is used in this comparison.

## What this means for the product

- **Stage 2 now has a valid matched ten-hour A/B pair under v8.2 showing a
  large measured drain reduction** in this screen-on scenario: mean current
  42.2% lower, charge counter 44.8% lower, capacity 69% vs 44% after 10 h,
  projecting roughly 12.6–14.5 extra hours on this 5,000 mAh battery.
- This supports the “10 hours longer” claim **only as a one-pair,
  screen-on wake-lock projection on one Itel A673L / Android 15**, with the
  bright-baseline 220 vs low-brightness policy comparison above. It is not
  proof of +10 h in real use or on other phones, and the website must remain
  untouched until the owner approves any wording.
- Next: repeat the matched pair (ideally same time of day) to test
  reproducibility, test real usage and other brands, tune thresholds from
  combined data, and fix the remaining reporting/automation gaps surfaced by
  the completion incident.
