# 28–29 Dec 2026 matched 10-hour A/B drain — rewritten PowerPolicy (v8.1)

Second completed **matched ten-hour A/B** on the same Itel A673L / Android 15
with the gated in-app `PowerService` drain logger (15-column CSV, 10-second
rows, screen wake lock, standaloneTest APK, package `com.optimizer`, safe mode,
strict app blocking off). Run A is the valid **27–28 Dec** Power Mode OFF
baseline reused untouched from [`../2026-12-27/`](../2026-12-27/); Run B used
the rewritten **v8.1 / versionCode 13** policy (commit `063c3a95`). Both runs
started at physical **100%** and ran **600 minutes** with screen baseline
220 brightness manual, brightness mode 0, screen timeout 15000 ms, interactive
screen on and hardware charging disabled via
`/sys/devices/platform/charger-manager/tran_aichg_disable_charger=1`.

## Result in one line

**Power Mode ON reduced drain in this matched 10-hour pair: mean `current_now`
draw was 14.9% lower (236.5 vs 277.9 mA) and charge-counter drain was 16.5%
lower (234.5 vs 281.0 mA), finishing at 53% vs 44%.** Projected runtime rises
from ~17.99 h to ~21.14 h (+3.15 h, +17.5%) by mean current, or ~17.80 h to
~21.32 h (+3.52 h, +19.8%) by charge counter. **This is a measured ~3.2–3.5 h
improvement in this one screen-on scenario, not a 10-hour increase and not yet
a general claim.**

## Files

| File | Purpose |
|---|---|
| `drain_B_sys.csv` | Run B raw CSV — 3,597 rows, SHA-256 `7ef6f13651d64c5e882028929f78cb7d47726d8ea6e52bd26572239600ad093f` |
| `drain_B_meta`, `drain_B_done` | Run B arm key / completion (`done duration`) |
| `../2026-12-27/drain_A_sys.csv` | Run A baseline raw CSV — 3,597 rows, SHA-256 `fe412e992e5f465d127266bdb9eb8cb50ac97f632a83ba395bdf77fb96514824` (untouched) |
| `../2026-12-27/drain_B_sys.csv` | Old-policy Run B evidence preserved separately; not used here |

## Protocol / validation

- **Run A (Power Mode OFF, reused):** 3,597 rows, 2026-12-27 20:35:43 →
  2026-12-28 06:35:47 WAT, 600.07 min. Every row `brightness=220`,
  `policy=off`, `active=false`, `charging=false`, `interactive=true`, status
  `Discharging`.
- **Run B (Power Mode ON, v8.1 policy):** 3,597 rows, 2026-12-28 23:58:55 →
  2026-12-29 09:58:58 WAT, 600.05 min. Every row `active=true`,
  `charging=false`, `interactive=true`, status `Discharging`; brightness
  values 135 / 200 as applied. Strict app blocking was off (safe mode).
- Both CSVs: max row gap 11 s, **0** gaps >15 s or >30 s, **0** positive
  `current_now` rows, **0** `charge_counter` increases, **0** charging rows.
- `validate_csv` checks pass for A and B:
  - A: `rows=3597 duration=36004s positive_rows=0 counter_increases=0 gaps_gt30s=0 active_true=0 policy_off=3597`
  - B: `rows=3597 duration=36003s positive_rows=0 counter_increases=0 gaps_gt30s=0 active_true=3597 policy_off=0`
- Run B's phone-side guard logged one charger-disable reassert at 01:11
  (`count 1`) with no charging current; the CSV stayed clean. A host reboot at
  08:19 was recovered by the phone-side `drain_arm='B 36000'`; the orchestrator
  resumed, validated, pulled and restored the phone.

## Measured results (`compare_windows.py ../2026-12-27/drain_A_sys.csv drain_B_sys.csv`)

| Metric | Run A — Power Mode OFF | Run B — Power Mode ON (v8.1) |
|---|---:|---:|
| Rows / duration | 3,597 / 600.07 min | 3,597 / 600.05 min |
| Physical capacity | 100% → 44% | 100% → 53% |
| Charge counter | 4,995,000 → 2,185,000 µAh (−2,810 mAh) | 5,000,000 → 2,655,000 µAh (−2,345 mAh) |
| Charge-counter endpoint rate | 281.0 mA | 234.5 mA |
| Charge-counter regression slope | 288.7 mA | 245.3 mA |
| `current_now` mean | −277.9 mA | −236.5 mA |
| `current_now` median | −255.0 mA | −214.0 mA |
| `current_now` min / max | −1001 / −192 mA | −940 / −145 mA |
| `current_now` SD | 69.2 mA | 72.0 mA |
| Projection from `current_now` @5000 mAh | 17.99 h | 21.14 h |
| Projection from counter endpoint | 17.80 h | 21.32 h |
| Applied brightness | 220 (all 3597 rows) | 200: 2950 rows (492.1 min); 135: 647 rows (107.8 min) |
| Policy rows | `off` 3597 | `balanced` 1558, `saver` 2039 |
| Active rows | 0 | 3597 |
| Charging rows | 0 | 0 |

Differences:

- Mean current magnitude: **B draws 41.5 mA less** than A (**14.9% lower**).
- Charge-counter endpoint rate: B is 46.5 mA lower (**16.5% lower**).
- Charge-counter regression slope: B is 43.4 mA lower (**15.0% lower**).
- Both independent drain measures and the capacity drop (56% vs 47% over the
  same 10 hours) agree in direction and magnitude: **a real saving in this
  scenario**.

## Run B policy / applied settings timeline

| Clock (WAT) | Duration | CSV policy | Applied brightness | Capacity |
|---|---:|---|---:|---|
| 23:58:55–00:07:36 | 8.7 min | `saver` | 135 | 100% |
| 00:07:46 | 1 row | `saver` | 200 | 100% |
| 00:07:56–04:27:45 | 259.8 min | `balanced` | 200 | 100% → 81% |
| 04:27:55–08:19:52 | 232.0 min | `saver` | 200 | 80% → 61% |
| 08:20:02–09:58:58 | 98.9 min | `saver` | 135 | 61% → 53% |

- Initial projection (`level × 4` before 10 min of evidence) chose SAVER at
  brightness 135, then moved to BALANCED 200 after ~9 min.
- At 80% the policy switched to `saver`, but **applied brightness stayed at
  200 for 232 min instead of dropping to 135**. Brightness changed to 135 at
  08:20:02, exactly when the host-reboot resume path ran `dumpsys battery reset`
  (which also triggered a refresh). This is a control-application gap to fix
  before the next run; the matched pair is still valid, and the measured saving
  was achieved with brightness 200 for 82% of Run B (vs 220 in Run A) and 135
  for only 108 min.
- Screen timeout stayed 15000 ms for the whole run because the original
  timeout was already 15000 ms and Power Mode never lengthens the user's value.
- SAVER trimming was requested from 80% onward; the CSV records only
  `recent_count=0`, so trimming impact cannot be separated from brightness.

## Measurement limitations

- **One matched pair only.** Run A was reused from 27–28 Dec. Time of day was
  not identical: A ran 20:35–06:35 WAT (overnight), B ran 23:58–09:59 WAT
  (night + morning). Ambient temperature was not controlled.
- Run B ran with the framework battery mock active (`dumpsys battery unplug` /
  `set status 3`) for most of the run, so CSV `voltage` and `temp` stayed
  frozen at 4372000 µV / 383 raw until 08:20:02 and then read live
  (3824000 µV / 309 at the end); voltage/temp are not usable for thermal
  comparisons. `capacity`, `charge_counter` and `current_now` came from
  `BatteryManager.getIntProperty` and tracked sysfs live. Run A's abstraction
  was similar at its start; primary drain metrics are unaffected.
- Screen-on wake-lock workload at high brightness is one specific scenario.
  Background trimming and the 30%-auto-start case were not isolated. Results
  are not a general proof for other phones, workloads, or real-world usage.
- The on-phone end summary displayed `100% → 100%` under the mock; the
  authoritative CSV capacity is 100% → 53% (physical gauge).

## Completion / cleanup

Run B finished at 09:59:02 (`done duration`), was pulled and validated, and
restored. The host-reboot resume path did not call the normal End Power Mode
step, so the session was still active after restore; at ~10:00–10:02 WAT the
session was ended via the standaloneTest control receiver, the original phone
settings were verified (`brightness=32`, mode 0, timeout 15000, lock timeout
null, `stay_on=0`, airplane 0, DND 0, accessibility off/unbound), drain
files/guard removed, charging enabled (`node=0`), battery mock reset, screen
off, battery 53% discharging. Strict mode stayed off.

## What this means for the product

- **Stage 2 now has a completed matched ten-hour A/B pair where the rewritten
  Power Policy measurably reduced drain** (~15% on both current and charge
  counter; ~3.2–3.5 h extra projected runtime in this scenario). The old
  policy pair in `measurements/2026-12-27/` showed no saving and is preserved
  as the earlier result.
- This **does not support “make your phone last 10 hours longer.”** The honest
  claim from this pair is: *in a matched 10-hour screen-on test on one Itel
  A673L / Android 15, Power Mode cut average current draw 14.9% and
  charge-counter drain 16.5% versus Power Mode off, projecting about 3.2–3.5
  extra hours.*
- At 30% battery, lasting 10 hours requires an average draw of ~150 mA on this
  5000 mAh battery; Run B averaged 236.5 mA. Brightness clamping alone is
  unlikely to close that gap, so the product must not promise 10 extra hours.
- Next tuning/verification steps: fix why SAVER did not apply brightness 135
  at 80% until the battery reset; run at least one more matched pair; test real
  usage and other brands; keep thresholds data-driven.
