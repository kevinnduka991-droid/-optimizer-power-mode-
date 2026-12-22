#!/usr/bin/env python3
"""Analyse the 18 Dec 2026 drain logs.

Usage:
  python3 compare_windows.py drain_A_sys.csv drain_B_sys.csv [limit_min]

The first 7 CSV columns are shared by both logs:
  unix_time, capacity, charge_counter_uAh, current_now_uA, voltage_uV,
  temp_raw, status

Run B files may carry extra columns (dumpsys + settings + foreground/overlay
flags). If limit_min is given, each run is truncated to that many minutes from
its first sample so the windows can be compared at equal length.
"""
import statistics
import sys


def load(path, limit_min=None):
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
                "cur": int(p[3]),
                "v": int(p[4]),
                "temp": int(p[5]),
                "status": p[6],
            }
            # 15-column PowerService drain harness layout.
            if len(p) == 15:
                row.update(
                    {
                        "brightness": int(p[7]),
                        "brightness_mode": int(p[8]),
                        "timeout": int(p[9]),
                        "interactive": p[10].strip().lower() == "true",
                        "policy": p[11].strip(),
                        "active": p[12].strip().lower() == "true",
                        "charging": p[13].strip().lower() == "true",
                        "recent": int(p[14]),
                    }
                )
            # Legacy 18 Dec Run B extra columns.
            elif len(p) >= 17:
                row.update(
                    {
                        "level": int(p[7]),
                        "dcc": int(p[8]),
                        "usb": p[9].strip().lower() == "true",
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
    if rows and limit_min is not None:
        start = rows[0]["t"]
        rows = [r for r in rows if r["t"] - start <= limit_min * 60 + 1]
    return rows


def summary(label, rows):
    t0, t1 = rows[0]["t"], rows[-1]["t"]
    dur_min = (t1 - t0) / 60.0
    cur = [r["cur"] / 1000.0 for r in rows if r["cur"] != 0]
    mean = sum(cur) / len(cur)
    sd = statistics.pstdev(cur) if len(cur) > 1 else 0.0
    drop = (rows[0]["cc"] - rows[-1]["cc"]) / 1000.0
    cc_ma = drop / dur_min * 60.0 if dur_min else 0.0
    xs = [(r["t"] - t0) / 60.0 for r in rows]
    ys = [r["cc"] / 1000.0 for r in rows]
    mx, my = sum(xs) / len(xs), sum(ys) / len(ys)
    den = sum((x - mx) ** 2 for x in xs)
    slope = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / den if den else 0.0
    print(f"== {label} ==")
    print(
        f"  rows={len(rows)} dur={dur_min:.2f} min "
        f"cap={rows[0]['cap']}%->{rows[-1]['cap']}% "
        f"(start {rows[0]['t']} end {rows[-1]['t']})"
    )
    print(
        f"  current_now mA: mean={mean:.1f} median={statistics.median(cur):.1f} "
        f"sd={sd:.1f} min={min(cur):.1f} max={max(cur):.1f}"
    )
    print(
        f"  charge_counter: {rows[0]['cc']} -> {rows[-1]['cc']} = {drop:.1f} mAh "
        f"over {dur_min:.2f} min => {cc_ma:.1f} mA endpoint"
    )
    print(f"  charge_counter regression slope={slope:.3f} mAh/min => {-slope*60:.1f} mA")
    print(f"  projected from current_now @5000mAh: {5000/abs(mean):.2f} h")
    if cc_ma > 0:
        print(f"  projected from charge_counter endpoint: {5000/cc_ma:.2f} h")
    print(
        f"  voltage mV: {rows[0]['v']/1000:.0f}->{rows[-1]['v']/1000:.0f}, "
        f"temp raw: {rows[0]['temp']}->{rows[-1]['temp']}"
    )
    if "brightness" in rows[0]:
        brs = sorted({r["brightness"] for r in rows})
        modes = sorted({r["brightness_mode"] for r in rows})
        tos = sorted({r["timeout"] for r in rows})
        policies = sorted({r["policy"] for r in rows})
        active_rows = sum(1 for r in rows if r["active"])
        charging_rows = sum(1 for r in rows if r["charging"])
        recent = [r["recent"] for r in rows]
        print(
            f"  settings brightness values={brs} mode={modes} timeout={tos} "
            f"policies={policies} active_rows={active_rows}/{len(rows)} "
            f"charging_rows={charging_rows} recent_count={min(recent)}..{max(recent)}"
        )
        if charging_rows or any(r["status"] in ("Charging", "Full") for r in rows):
            print("  WARNING: charging rows present; exclude this window")
    elif "br" in rows[0]:
        brs = sorted({r["br"] for r in rows})
        tos = sorted({r["to"] for r in rows})
        fx = sum(r["fx"] for r in rows)
        ov = sum(r["ov"] for r in rows)
        usb = sum(1 for r in rows if r["usb"])
        print(
            f"  settings brightness values={brs} timeout={tos} "
            f"calculator_focused_rows={fx}/{len(rows)} overlay_rows={ov} usb_rows={usb}"
        )
    print(
        f"  statuses={sorted({r['status'] for r in rows})}"
    )
    return {
        "dur": dur_min,
        "mean": mean,
        "median": statistics.median(cur),
        "drop": drop,
        "cc_ma": cc_ma,
        "rows": len(rows),
        "cap0": rows[0]["cap"],
        "cap1": rows[-1]["cap"],
    }


def main():
    a_path, b_path = sys.argv[1], sys.argv[2]
    limit = float(sys.argv[3]) if len(sys.argv) > 3 else None
    a = summary("Run A baseline (Power Mode OFF)", load(a_path, limit))
    b = summary("Run B Power Mode ON", load(b_path, limit))
    a_draw = abs(a["mean"])
    b_draw = abs(b["mean"])
    diff = a_draw - b_draw
    pct = diff / a_draw * 100.0 if a_draw else 0.0
    print("\n== Difference ==")
    if diff >= 0:
        print(
            f"  mean current magnitude: A={a_draw:.1f} mA B={b_draw:.1f} mA "
            f"diff={diff:.1f} mA ({pct:.1f}% lower draw in B)"
        )
    else:
        print(
            f"  mean current magnitude: A={a_draw:.1f} mA B={b_draw:.1f} mA "
            f"(B draws {-diff:.1f} mA more, {-pct:.1f}%)"
        )
    print(
        f"  median current: A={a['median']:.1f} mA B={b['median']:.1f} mA"
    )
    cc_diff = a["cc_ma"] - b["cc_ma"]
    print(
        f"  charge_counter rate: A={a['cc_ma']:.1f} mA B={b['cc_ma']:.1f} mA "
        f"diff={cc_diff:.1f} mA"
        + (" (B higher)" if cc_diff < 0 else " (B lower)")
    )


if __name__ == "__main__":
    main()
