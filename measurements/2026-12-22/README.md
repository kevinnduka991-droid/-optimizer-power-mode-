# 22–23 Dec 2026 drain pilot — Itel A673L / Android 15

Files in this folder keep the raw 15-column `PowerService` drain-logger CSVs
from the matched-length pilot. The phone was attached to USB for adb and
charging was disabled in hardware via
`/sys/devices/platform/charger-manager/tran_aichg_disable_charger=1`.

## Run A — Power Mode OFF (22 Dec 2026)

- File: `drain_A_sys.csv` — **490 rows / 81.6 min**, 22:31:04–23:52:38 WAT.
- Comparison window: **first 60 minutes** (360 rows, 22:31:04–23:30:57 WAT),
  capacity 34% → 24%.
- Brightness 220 manual, timeout 15000 ms, all rows `interactive=true`,
  `policy=off`, `active=false`, `charging=false`, status `Discharging`,
  `recent_count=0`.
- `current_now` mean **−454.1 mA** (median −389.0, min −1138, max −239);
  `charge_counter` 1,700,000 → 1,215,000 µAh = **485.0 mAh** over 59.88 min
  (485.9 mA endpoint rate; regression slope 449.7 mA).
- Projections @5000 mAh: **11.01 h** from current, **10.29 h** from counter.
- The full 81.6-minute log is kept; only its first 60 minutes are used for the
  equal-length comparison (full run: mean −462.4 mA, 670 mAh / 492.8 mA,
  capacity 34% → 21%).

## Run B — Power Mode ON (23 Dec 2026)

- File: `drain_B_sys.csv` — **361 rows / 60.0 min**, 09:00:06–10:00:08 WAT on 23 Dec 2026 (written by the gated in-app drain logger).
- Comparison window: first 60 minutes (360 rows, 09:00:06–09:59:58 WAT), physical capacity 14% → 8%; the one extra row at 10:00:08 is not used, matching how Run A uses only its first 360 rows.
- Framework battery mock stayed at level 20 / unplugged so `PowerController`
  kept `SAVER` applied (brightness clamped 220 → **135** manual; timeout stayed
  15000 ms). All rows `active=true`, `charging=false`, `interactive=true`,
  status `Discharging`. The CSV `policy` column is logged from the real
  `BatteryManager` capacity, so it reads `critical` in 87 rows and `saver` in 273 rows; the applied
  `brightness` column stayed **135**.
- `current_now` mean **-290.4 mA** (median -239.5, min
  -868.0, max -190.0);
  `charge_counter` 700,000 → 405,000 µAh = **295.0 mAh** over
  59.87 min (295.7 mA endpoint rate; regression slope 293.1 mA).
- Projections @5000 mAh: **17.22 h** from current, **16.91 h**
  from counter.
- All 360 rows: active=360/360, charging=0/360, interactive=360/360, status=Discharging, brightness=[135], mode=[0], timeout=[15000], recent_count=0..0, policy={'saver': 273, 'critical': 87}.

## Comparison — `compare_windows.py ... 60`

```
== Run A baseline (Power Mode OFF) ==
  rows=360 dur=59.88 min cap=34%->24% (start 1797975064 end 1797978657)
  current_now mA: mean=-454.1 median=-389.0 sd=202.4 min=-1138.0 max=-239.0
  charge_counter: 1700000 -> 1215000 = 485.0 mAh over 59.88 min => 485.9 mA endpoint
  charge_counter regression slope=-7.495 mAh/min => 449.7 mA
  projected from current_now @5000mAh: 11.01 h
  projected from charge_counter endpoint: 10.29 h
  voltage mV: 3764->3764, temp raw: 372->372
  settings brightness values=[220] mode=[0] timeout=[15000] policies=['off'] active_rows=0/360 charging_rows=0 recent_count=0..0
  statuses=['Discharging']
== Run B Power Mode ON ==
  rows=360 dur=59.87 min cap=14%->8% (start 1798012806 end 1798016398)
  current_now mA: mean=-290.4 median=-239.5 sd=128.4 min=-868.0 max=-190.0
  charge_counter: 700000 -> 405000 = 295.0 mAh over 59.87 min => 295.7 mA endpoint
  charge_counter regression slope=-4.885 mAh/min => 293.1 mA
  projected from current_now @5000mAh: 17.22 h
  projected from charge_counter endpoint: 16.91 h
  voltage mV: 3764->3764, temp raw: 372->372
  settings brightness values=[135] mode=[0] timeout=[15000] policies=['critical', 'saver'] active_rows=360/360 charging_rows=0 recent_count=0..0
  statuses=['Discharging']

== Difference ==
  mean current magnitude: A=454.1 mA B=290.4 mA diff=163.7 mA (36.1% lower draw in B)
  median current: A=-389.0 mA B=-239.5 mA
  charge_counter rate: A=485.9 mA B=295.7 mA diff=190.3 mA (B lower)
```

**Pilot result:** both drain measures were lower in B: mean `current_now` magnitude was 290.4 mA in B vs 454.1 mA in A (163.7 mA / 36.0% lower), and the charge-counter rate was 295.7 mA vs 485.9 mA (190.2 mA / 39.1% lower).

Both logged drain measures moved in the same direction: lower mean current draw and a slower charge-counter fall in B, consistent with the brightness clamp (220 → 135) and SAVER policy trimming. That is evidence that the intervention reduced draw under these pilot conditions, but it is not a ten-hour result and not a promise of hours.

Framework battery mock at 20% unplugged; applied brightness stayed 135 in every row; CSV policy column counts: {'saver': 273, 'critical': 87}.

## What this is not

- **Not a ten-hour result.** Both windows are 60 minutes, not a full discharge.
- **Not fully matched.** Both windows used the same phone and the same 15-column
  in-app drain logger (screen wake lock, 10-second rows, timeout 15000 ms), but
  the physical starting capacity differed (A 34% vs B 14%), as did time
  of day and battery state. Run B also had the App blocker accessibility
  service bound (Setup's 4/4 gate before starting Power Mode), while Run A was
  a Power Mode OFF baseline. The framework battery mock was used for Run B; the
  CSV `voltage`/`temp` columns come from the sticky framework broadcast and are
  not reliable under the mock (Run A shows a constant 3764 mV / 372 raw).
- Screen brightness differed by design (220 → 135) because that is the
  intervention; background trimming was active in B as part of `SAVER`.
- Thresholds remain first guesses until a full matched ten-hour A/B pair is
  completed.
