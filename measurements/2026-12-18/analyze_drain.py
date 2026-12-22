#!/usr/bin/env python3
"""Summarise an on-phone drain log written by PowerService.

Supports the legacy 7-column log (timestamp,cap,charge_counter,current_ua,
voltage_uv,temp,status) and the 15-column drain harness log:
  unix_time,cap,charge_counter,current_now,voltage,temp,status,
  brightness,brightness_mode,timeout,interactive,policy,active,charging,
  recent_count

Units: unix_time s, charge_counter uAh, current_now uA (negative while
discharging on this phone), voltage uV, temp tenths of C raw.
"""
import sys
from collections import Counter


def _bool(value):
    return str(value).strip().lower() == "true"


def load(path):
    rows = []
    for line in open(path, encoding="utf-8", errors="ignore"):
        p = line.strip().split(",")
        if len(p) < 7:
            continue
        try:
            row = {
                "t": int(p[0]),
                "cap": int(p[1]),
                "cc": int(p[2]),
                "cur_ua": int(p[3]),
                "v_uv": int(p[4]),
                "temp": int(p[5]),
                "status": p[6].strip(),
            }
            if len(p) == 15:
                row.update(
                    {
                        "brightness": int(p[7]),
                        "brightness_mode": int(p[8]),
                        "timeout": int(p[9]),
                        "interactive": _bool(p[10]),
                        "policy": p[11].strip(),
                        "active": _bool(p[12]),
                        "charging": _bool(p[13]),
                        "recent_count": int(p[14]),
                    }
                )
            elif len(p) >= 17:
                # Legacy 18 Dec Run B experimental layout.
                row.update(
                    {
                        "level": int(p[7]),
                        "dcc": int(p[8]),
                        "usb": _bool(p[9]),
                        "bstat": int(p[10]),
                        "volt": int(p[11]),
                        "btemp": int(p[12]),
                        "br": int(p[13]),
                        "to": int(p[14]),
                        "fx": int(p[15]),
                        "ov": int(p[16]),
                    }
                )
            rows.append(row)
        except ValueError:
            continue
    return rows


def window(rows, start_min=None, end_min=None):
    if not rows:
        return []
    t0 = rows[0]["t"]
    out = []
    for r in rows:
        m = (r["t"] - t0) / 60.0
        if start_min is not None and m < start_min:
            continue
        if end_min is not None and m > end_min:
            continue
        out.append(r)
    return out


def summarise(label, rows):
    if len(rows) < 2:
        print(f"{label}: not enough samples ({len(rows)})")
        return None
    t0, t1 = rows[0]["t"], rows[-1]["t"]
    dur_min = (t1 - t0) / 60.0
    nonzero = [r["cur_ua"] / 1000.0 for r in rows if r["cur_ua"] != 0]
    cur = nonzero or [r["cur_ua"] / 1000.0 for r in rows]
    mean_ma = sum(cur) / len(cur)
    cc0, cc1 = rows[0]["cc"], rows[-1]["cc"]
    drop_mah = (cc0 - cc1) / 1000.0
    cc_ma = drop_mah / dur_min * 60.0 if dur_min > 0 else 0.0
    cap_start, cap_end = rows[0]["cap"], rows[-1]["cap"]
    print(f"== {label} ==")
    print(
        f"  window: {dur_min:.1f} min ({len(rows)} samples) "
        f"cap {cap_start}% -> {cap_end}%"
    )
    print(
        f"  current_now: mean {mean_ma:.1f} mA  min {min(cur):.1f}  max {max(cur):.1f}"
        f"  (zero rows skipped: {len(rows) - len(nonzero)})"
    )
    print(
        f"  charge_counter: {cc0} -> {cc1} = {drop_mah:.1f} mAh "
        f"-> {cc_ma:.1f} mA avg"
    )
    if mean_ma != 0:
        print(f"  projected from current_now @5000mAh: {5000.0 / abs(mean_ma):.2f} h")
    if cc_ma > 0:
        print(f"  projected from charge_counter: {5000.0 / cc_ma:.2f} h")

    statuses = sorted({r["status"] for r in rows})
    print(f"  statuses: {', '.join(statuses)}")
    if "brightness" in rows[0]:
        modes = sorted({r["brightness_mode"] for r in rows})
        tos = sorted({r["timeout"] for r in rows})
        brs = sorted({r["brightness"] for r in rows})
        policies = Counter(r["policy"] for r in rows)
        active_rows = sum(1 for r in rows if r["active"])
        charging_rows = sum(1 for r in rows if r["charging"])
        recent = [r["recent_count"] for r in rows]
        interactive_rows = sum(1 for r in rows if r["interactive"])
        print(
            f"  harness: brightness={brs} mode={modes} timeout_ms={tos} "
            f"interactive_rows={interactive_rows}/{len(rows)}"
        )
        print(
            f"  policy: {dict(policies)} active_rows={active_rows}/{len(rows)} "
            f"charging_rows={charging_rows} recent_count={min(recent)}..{max(recent)}"
        )
        if charging_rows or any(s in ("Charging", "Full") for s in statuses):
            print("  WARNING: charging rows present; this is not a clean battery drain window")
    elif "br" in rows[0]:
        brs = sorted({r["br"] for r in rows})
        tos = sorted({r["to"] for r in rows})
        fx = sum(r["fx"] for r in rows)
        ov = sum(r["ov"] for r in rows)
        usb = sum(1 for r in rows if r["usb"])
        print(
            f"  harness: brightness={brs} timeout={tos} "
            f"calculator_focused_rows={fx}/{len(rows)} overlay_rows={ov} usb_rows={usb}"
        )
    return {
        "dur_min": dur_min,
        "mean_ma": mean_ma,
        "cc_ma": cc_ma,
        "drop_mah": drop_mah,
        "cap_start": cap_start,
        "cap_end": cap_end,
    }


if __name__ == "__main__":
    path = sys.argv[1]
    rows = load(path)
    if not rows:
        print(f"No data rows in {path}")
        sys.exit(1)
    summarise("FULL", rows)
    # Split into 10-minute windows from first sample
    t0 = rows[0]["t"]
    total = (rows[-1]["t"] - t0) / 60.0
    m = 0
    while m + 10 <= total + 0.01:
        seg = [r for r in rows if m <= (r["t"] - t0) / 60.0 < m + 10]
        summarise(f"min {m:.0f}-{m+10:.0f}", seg)
        m += 10
