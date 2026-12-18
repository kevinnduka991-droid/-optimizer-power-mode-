#!/usr/bin/env python3
"""Summarise an on-phone drain log from sysfs (timestamp,cap,charge_counter,current_ua,voltage_uv,temp,status)."""
import sys


def load(path):
    rows = []
    for line in open(path, encoding="utf-8", errors="ignore"):
        p = line.strip().split(",")
        if len(p) != 7:
            continue
        try:
            rows.append(
                {
                    "t": int(p[0]),
                    "cap": int(p[1]),
                    "cc": int(p[2]),
                    "cur_ua": int(p[3]),
                    "v_uv": int(p[4]),
                    "temp": int(p[5]),
                    "status": p[6],
                }
            )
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
    cur = [r["cur_ua"] / 1000.0 for r in rows]
    mean_ma = sum(cur) / len(cur)
    cc0, cc1 = rows[0]["cc"], rows[-1]["cc"]
    drop_mah = (cc0 - cc1) / 1000.0
    cc_ma = drop_mah / dur_min * 60.0 if dur_min > 0 else 0.0
    cap_start, cap_end = rows[0]["cap"], rows[-1]["cap"]
    print(f"== {label} ==")
    print(f"  window: {dur_min:.1f} min ({len(rows)} samples) cap {cap_start}% -> {cap_end}%")
    print(f"  current_now: mean {mean_ma:.1f} mA  min {min(cur):.1f}  max {max(cur):.1f}")
    print(f"  charge_counter: {cc0} -> {cc1} = {drop_mah:.1f} mAh -> {cc_ma:.1f} mA avg")
    if mean_ma > 0:
        print(f"  projected from current_now @5000mAh: {5000.0 / abs(mean_ma):.2f} h")
    if cc_ma > 0:
        print(f"  projected from charge_counter: {5000.0 / cc_ma:.2f} h")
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
    summarise("FULL", rows)
    # Split into 10-minute windows from first sample
    t0 = rows[0]["t"]
    total = (rows[-1]["t"] - t0) / 60.0
    m = 0
    while m + 10 <= total + 0.01:
        seg = [r for r in rows if m <= (r["t"] - t0) / 60.0 < m + 10]
        summarise(f"min {m:.0f}-{m+10:.0f}", seg)
        m += 10
