# 27–28 Dec 2026 matched 10-hour A/B drain — Itel A673L / Android 15

First completed **matched ten-hour A/B** with the gated in-app `PowerService`
drain logger (15-column CSV, 10-second rows, screen wake lock, QuickRecharge
v8.0 / versionCode 12 standaloneTest APK, package `com.optimizer`, safe mode,
strict app blocking off). Both runs started at physical **100%** and ran
**600 minutes** with brightness baseline 220 manual, brightness mode 0, screen
timeout 15000 ms, interactive screen on and hardware charging disabled via
`/sys/devices/platform/charger-manager/tran_aichg_disable_charger=1`.

## Result in one line

**Power Mode ON did not measurably reduce drain in this matched 10-hour pair.**
Both runs used essentially the same energy (mean current 277.9 mA A vs
279.8 mA B, 0.7% higher in B; charge counter 2810 mAh A vs 2805 mAh B, 0.2%
lower in B) and both ended at **44%**. The adaptive policy decided the phone
was "on track" for the 10-hour target and returned to FULL brightness 220 for
**92.7% of Run B**.

## Files

| File | Purpose |
|---|---|
| `drain_A_sys.csv` | Run A raw CSV — 3,597 rows, SHA-256 `fe412e992e5f465d127266bdb9eb8cb50ac97f632a83ba395bdf77fb96514824` |
| `drain_A_meta`, `drain_A_done` | Run A arm key / completion (`done duration`) |
| `drain_B_sys.csv` | Run B raw CSV — 3,597 rows, SHA-256 `44141d32ecfa7229612cc87d655823fca54c2c23eb1087597d696af9de70645e` |
| `drain_B_meta`, `drain_B_done` | Run B arm key / completion (`done duration`) |
| `drain_B_guard.log` | Phone-side charger guard log (one reassert at 11:03:32, no charging) |
| `drain_B_session_end_ui.xml` | UI hierarchy after ending Power Mode |
| `invalid_A_*` | Earlier aborted attempts, never results |

## Protocol / validation

- Run A: Power Mode **OFF**, 3,597 rows, 2026-12-27 20:35:43 → 2026-12-28
  06:35:47 WAT, 600.07 min. Every row `brightness=220`, `policy=off`,
  `active=false`, `charging=false`, `interactive=true`, status `Discharging`.
- Run B: Power Mode **ON**, 3,597 rows, 2026-12-28 10:40:37 → 20:40:39 WAT,
  600.03 min. Every row `active=true`, `charging=false`, `interactive=true`,
  status `Discharging`; brightness values 135 / 200 / 220 as the adaptive
  policy ran. Strict app blocking was off (safe mode).
- Both CSVs: max row gap 11 s, **0** gaps >15 s or >30 s, **0** positive
  `current_now` rows, **0** `charge_counter` increases, **0** charging rows.
- `validate_csv` checks pass for A and B:
  - A: `rows=3597 duration=36004s positive_rows=0 counter_increases=0 gaps_gt30s=0 active_true=0 policy_off=3597`
  - B: `rows=3597 duration=36002s positive_rows=0 counter_increases=0 gaps_gt30s=0 active_true=3597 policy_off=0`
- Run A had one charger-guard reassert; Run B had one guard reassert at
  11:03:32 while current was still negative (−227 mA); no charging occurred and
  both CSVs stayed clean.

## Measured results (`compare_windows.py drain_A_sys.csv drain_B_sys.csv`)

| Metric | Run A — Power Mode OFF | Run B — Power Mode ON |
|---|---:|---:|
| Rows / duration | 3,597 / 600.07 min | 3,597 / 600.03 min |
| Physical capacity | 100% → 44% | 100% → 44% |
| Charge counter | 4,995,000 → 2,185,000 µAh (−2,810 mAh) | 5,000,000 → 2,195,000 µAh (−2,805 mAh) |
| Charge-counter endpoint rate | 281.0 mA | 280.5 mA |
| Charge-counter regression slope | 288.7 mA | 293.3 mA |
| `current_now` mean | −277.9 mA | −279.8 mA |
| `current_now` median | −255.0 mA | −252.0 mA |
| `current_now` min / max | −1001 / −192 mA | −933 / −141 mA |
| `current_now` SD | 69.2 mA | 91.0 mA |
| Projection from `current_now` @5000 mAh | 17.99 h | 17.87 h |
| Projection from counter endpoint | 17.80 h | 17.83 h |
| Applied brightness | 220 (all 3597 rows) | 135: 53 rows (8.8 min); 200: 210 rows (35.0 min); 220: 3334 rows (556.1 min / 92.7%) |
| Policy rows | `off` 3597 | `full` 3387, `balanced` 155, `saver` 55 |
| Active rows | 0 | 3597 |
| Charging rows | 0 | 0 |

Differences:
- Mean current magnitude: **B draws 1.9 mA more** than A (+0.7%).
- Charge-counter endpoint rate: B is 0.5 mA lower (0.2%).
- Charge-counter regression slope: B is 4.6 mA higher (1.6%).
- Both measures and the identical 100→44% capacity drop mean **no meaningful
  difference**; this pair does not demonstrate savings.

## Why Power Mode barely intervened

Run B's adaptive `PowerPolicy` timeline:

- 10:40:37–10:49:28 (8.8 min): `saver`, brightness **135**
- 10:49:28–11:24:30 (~35 min): brightness **200** as the policy passed through
  `saver` → `balanced` → `full`
- 11:24:30–20:26:48 (542.3 min): `full`, brightness **220**
- 20:26:48–20:40:39 (13.8 min): `balanced` (brightness stayed capped by the
  run baseline at 220)

At the start, the policy's early projection estimated 400 min remaining
(`level × 4` before 10 minutes of evidence), so it chose SAVER. After 10+
minutes the real drain projected far beyond the 600-minute target, so it
declared "on track: 600m projected" and relaxed to FULL. Because the phone
would last ~17.8 h at the measured drain, the 600-minute target was already
satisfied without clamping; brightness sat at 220 for the rest of the run.

## Measurement limitations

- One pair only; time of day differed (Run A overnight 20:35–06:35, Run B
  daytime 10:40–20:40). Ambient temperature was not controlled.
- Run B ran with the framework battery mock active (`dumpsys battery unplug` /
  `set status 3`) for the whole run, so the CSV `voltage` and `temp` columns are
  frozen at 4392000 µV / 342 raw and are not usable for thermal/voltage
  comparisons. `capacity`, `charge_counter` and `current_now` came from
  `BatteryManager.getIntProperty` and tracked sysfs live (e.g. phone sysfs at
  completion: capacity 43%, counter 2,150,000 µAh, current −498 mA). Run A's
  sticky voltage/temp also started frozen until the host restart reset the mock
  mid-run; its voltage/temp then updated live. Primary drain metrics are
  unaffected.
- The on-phone end summary displayed "100% → 100%" because of the mock; the
  authoritative CSV capacity is 100% → 44% (physical gauge).
- Screen-on wake-lock workload with brightness 220 is one specific scenario;
  background trimming was minimal under FULL and its effect was not isolated.
  Results are not a general proof for other phones or workloads.

## Completion incident (recovered manually)

At 20:40:41 Run B reached `done duration` (phone-side logger wrote all 3,597
rows and `drain_B_done`), but Wi-Fi adb to `192.168.0.149:5555` dropped at that
moment (`device offline` / connection reset). The orchestrator completed
phone-side logging but could not pull the CSV, end Power Mode, validate or
restore the phone, and logged `Run B failed validation: missing ...`.

Recovery on 28 Dec 2026 ~20:44–20:47 WAT over Wi-Fi adb:

1. Pulled `drain_B_sys.csv`, `drain_B_meta`, `drain_B_done`, `drain_guard.log`
   and the end-of-session UI dump.
2. Validated Run B (above) — valid; both CSVs now in this folder.
3. Tapped `END POWER MODE` through the Active UI; Power Mode ended (Session
   Complete, Power Mode off).
4. Removed the drain arm, stopped the phone-side guard, re-enabled charging
   (`node=0`), reset the battery mock, cleared forced deep idle, deleted the
   172800000 ms lock-screen timeout, restored original settings
   (`brightness=32`, mode 0, timeout 15000, `stay_on=0`, airplane 0, DND 0,
   accessibility off), and put the screen to sleep. Real phone battery after
   recovery: 43%, live counter 2,150,000 µAh, discharging, `node=0`.

## What this means for the product

- Stage 2 now has a **completed, matched ten-hour A/B measurement**; no longer
  "not run". The honest measured answer is **no measurable saving in this
  scenario**, so the "last 10 hours longer" website headline must not be
  presented as measured or proven.
- Next tuning decision: either change `PowerPolicy` so it actually keeps
  SAVER/BALANCED constraints when the goal is extending runtime beyond baseline
  (rather than only reaching a 600-minute target that a 17.8 h baseline already
  meets), then rerun Run B matched to this A; or test the real 30%-auto-start
  scenario where the current policy does engage. From these numbers, ~150 mA
  average would be needed for 10 h from 30% (30% × 5000 mAh / 10 h); SAVER at
  brightness 135 drew ~196 mA in the early Run B rows, so brightness clamping
  alone is unlikely to reach 10 h from 30%.
