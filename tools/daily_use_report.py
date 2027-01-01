#!/usr/bin/env python3
"""Validate and summarize realistic daily-use A/B logs.

Reads standaloneTest DailyLoggerService CSV files:
  daily_<label>_sys.csv (plus optional _meta.txt / _stop.txt)
and reports honest use-normalized metrics. It never assumes two days had
identical usage: screen-on time, unlocks, discharge segments and charging
time are reported alongside drain so differences are visible.

Usage:
  python3 tools/daily_use_report.py validate FILE.csv [--min-hours 20]
  python3 tools/daily_use_report.py report DIR [--json]
"""

from __future__ import annotations

import argparse
import csv
import glob
import json
import os
import statistics
import sys
from typing import Any

EXPECTED_HEADER = [
    "unix_time",
    "elapsed_s",
    "cap",
    "charge_counter",
    "current_now",
    "voltage",
    "temp",
    "status",
    "plugged",
    "charging",
    "brightness",
    "brightness_mode",
    "timeout",
    "interactive",
    "screen_on_ms",
    "unlocks",
    "active",
    "auto_started",
    "start_level",
    "elapsed_minutes",
    "recent_count",
]
INT_COLS = {
    "unix_time",
    "elapsed_s",
    "cap",
    "charge_counter",
    "current_now",
    "voltage",
    "temp",
    "plugged",
    "brightness",
    "brightness_mode",
    "timeout",
    "screen_on_ms",
    "unlocks",
    "start_level",
    "elapsed_minutes",
    "recent_count",
}
BOOL_COLS = {"charging", "interactive", "active", "auto_started"}

# Primary comparison, fixed on 1 Jan 2027 before any B day existed. Power Mode
# only acts from 30% down, so whole-day averages mostly measure untreated hours.
# Do not change these after B1 starts.
ZONE_TOP = 30
ZONE_END = 10
ZONE_MIN_ACTIVE_SHARE = 0.95
ZONE_MAX_SCREEN_SHARE_DIFF = 0.15


def parse_bool(value: str) -> bool | None:
    v = str(value).strip().lower()
    if v in ("true", "1"):
        return True
    if v in ("false", "0"):
        return False
    return None


def load_csv(path: str) -> tuple[list[dict[str, Any]], list[str]]:
    errors: list[str] = []
    rows: list[dict[str, Any]] = []
    with open(path, "r", newline="", encoding="utf-8") as handle:
        reader = csv.DictReader(handle)
        if reader.fieldnames is None:
            return [], ["empty file"]
        if reader.fieldnames != EXPECTED_HEADER:
            errors.append(f"header mismatch: expected {EXPECTED_HEADER}, got {reader.fieldnames}")
            return [], errors
        for line_no, raw in enumerate(reader, start=2):
            if not raw or not any((raw.get(k) or "").strip() for k in raw):
                continue
            row: dict[str, Any] = {}
            try:
                for key in EXPECTED_HEADER:
                    value = raw.get(key)
                    if value is None or value == "":
                        raise ValueError(f"missing {key}")
                    if key in INT_COLS:
                        row[key] = int(float(value))
                    elif key in BOOL_COLS:
                        parsed = parse_bool(value)
                        if parsed is None:
                            raise ValueError(f"bad bool {key}={value!r}")
                        row[key] = parsed
                    else:
                        row[key] = value.strip()
            except Exception as exc:  # noqa: BLE001 - report the actual bad row
                errors.append(f"line {line_no}: {exc}")
                continue
            rows.append(row)
    return rows, errors


def load_meta(path: str) -> dict[str, str]:
    meta: dict[str, str] = {}
    if not os.path.exists(path):
        return meta
    with open(path, "r", encoding="utf-8") as handle:
        for line in handle:
            if "=" in line:
                key, value = line.strip().split("=", 1)
                meta[key.strip()] = value.strip()
    return meta


def mean_or_none(values: list[float]) -> float | None:
    return statistics.fmean(values) if values else None


def current_magnitude(rows: list[dict[str, Any]]) -> float | None:
    """Mean |current_now| in mA for discharging rows (mA positive)."""
    vals = [abs(r["current_now"]) / 1000.0 for r in rows if not r["charging"]]
    return mean_or_none(vals)


def low_zone(rows: list[dict[str, Any]], arm: str) -> dict[str, Any]:
    """Drain from the first row at <=30% to the first row at <=10%.

    Both arms use the same cut, so B includes the moments before auto-start.
    Uses charge-counter endpoints, not mean current: samples are sparse while
    the phone sleeps. Expects time-sorted rows with unix_time in seconds.
    """
    notes: list[str] = []
    out: dict[str, Any] = {"usable": False, "notes": notes}
    start = next((i for i, r in enumerate(rows) if r["cap"] <= ZONE_TOP), None)
    if start is None:
        notes.append(f"never reached {ZONE_TOP}%")
        return out
    end = next((i for i in range(start, len(rows)) if rows[i]["cap"] <= ZONE_END), None)
    if end is None:
        notes.append(f"ended at {rows[-1]['cap']}%, before {ZONE_END}%")
        end = len(rows) - 1
    zone = rows[start : end + 1]
    first, last = zone[0], zone[-1]
    if first["cap"] != ZONE_TOP:
        notes.append(f"first zone row is {first['cap']}%, not {ZONE_TOP}%")
    if any(r["charging"] for r in zone):
        notes.append("charging inside the zone")
    hours = (last["unix_time"] - first["unix_time"]) / 3600.0
    mah = (first["charge_counter"] - last["charge_counter"]) / 1000.0
    if hours <= 0 or mah <= 0:
        notes.append("no measurable drain in the zone")
        return out
    screen_h = (last["screen_on_ms"] - first["screen_on_ms"]) / 3_600_000.0
    # Each interval counts as active when the row that closes it is active.
    active_h = sum(
        b["unix_time"] - a["unix_time"] for a, b in zip(zone, zone[1:]) if b["active"]
    ) / 3600.0
    if arm == "B" and active_h / hours < ZONE_MIN_ACTIVE_SHARE:
        notes.append(
            f"Power Mode active for only {active_h / hours:.0%} of the zone "
            f"(need {ZONE_MIN_ACTIVE_SHARE:.0%})"
        )
    out.update(
        {
            "start_cap": first["cap"],
            "end_cap": last["cap"],
            "hours": round(hours, 4),
            "mAh": round(mah, 3),
            "mAh_per_hour": round(mah / hours, 2),
            "pct_per_hour": round((first["cap"] - last["cap"]) / hours, 3),
            "screen_on_hours": round(screen_h, 4),
            "screen_on_share": round(screen_h / hours, 4),
            "active_share": round(active_h / hours, 4),
        }
    )
    out["usable"] = not notes
    return out


def compare_low_zone(files: list[dict[str, Any]]) -> dict[str, Any]:
    """Primary result: B vs A drain rate from 30% to 10%, usable days only."""
    days: dict[str, list[dict[str, Any]]] = {"A": [], "B": []}
    for item in files:
        arm = arm_of(item["label"])
        if arm in days and item.get("valid") and item.get("low_zone", {}).get("usable"):
            days[arm].append(item["low_zone"])
    out: dict[str, Any] = {"days_A": len(days["A"]), "days_B": len(days["B"])}
    if not days["A"] or not days["B"]:
        out["status"] = "not enough usable days"
        return out
    for key in ("mAh_per_hour", "hours", "screen_on_share"):
        for arm in ("A", "B"):
            out[f"{key}_{arm}"] = round(statistics.fmean(d[key] for d in days[arm]), 4)
    out["drain_change_pct"] = round(
        (out["mAh_per_hour_B"] / out["mAh_per_hour_A"] - 1) * 100, 2
    )
    shares = [d["screen_on_share"] for arm in days.values() for d in arm]
    out["screen_share_spread"] = round(max(shares) - min(shares), 4)
    out["ranges_overlap"] = max(d["mAh_per_hour"] for d in days["B"]) >= min(
        d["mAh_per_hour"] for d in days["A"]
    )
    if out["screen_share_spread"] > ZONE_MAX_SCREEN_SHARE_DIFF:
        out["status"] = "not comparable: screen use differs too much between days"
    elif min(len(days["A"]), len(days["B"])) < 2:
        out["status"] = "preliminary: fewer than 2 usable days per arm"
    elif out["ranges_overlap"]:
        out["status"] = "inconclusive: A and B days overlap"
    else:
        out["status"] = "B days all drained slower than A days"
    return out


def analyze_file(path: str) -> dict[str, Any]:
    rows, errors = load_csv(path)
    label = os.path.basename(path).replace("daily_", "").replace("_sys.csv", "")
    meta = load_meta(path.replace("_sys.csv", "_meta.txt"))
    stop = load_meta(path.replace("_sys.csv", "_stop.txt"))
    result: dict[str, Any] = {
        "label": label,
        "file": path,
        "meta": meta,
        "stop": stop,
        "errors": errors,
        "valid": False,
    }
    if len(rows) < 2:
        result["errors"].append(f"only {len(rows)} usable row(s)")
        return result

    # DailyLoggerService writes unix_time in milliseconds; older/hand-made
    # samples may use seconds. Normalise to seconds so duration/gap maths and
    # validation are correct for both.
    for row in rows:
        if row["unix_time"] > 100_000_000_000:
            row["unix_time"] = row["unix_time"] / 1000.0

    non_monotonic = sum(
        1 for a, b in zip(rows, rows[1:]) if b["unix_time"] < a["unix_time"]
    )
    if non_monotonic:
        result["errors"].append(f"{non_monotonic} non-monotonic timestamp(s)")
    rows.sort(key=lambda r: r["unix_time"])
    first, last = rows[0], rows[-1]
    duration_h = (last["unix_time"] - first["unix_time"]) / 3600.0
    gaps = [
        b["unix_time"] - a["unix_time"] for a, b in zip(rows, rows[1:])
    ]

    # Discharge segments = consecutive rows with charging == false.
    discharge_segments: list[dict[str, Any]] = []
    current: list[dict[str, Any]] = []
    for row in rows:
        if row["charging"]:
            if len(current) >= 2:
                discharge_segments.append(_segment(current))
            current = []
        else:
            current.append(row)
    if len(current) >= 2:
        discharge_segments.append(_segment(current))

    discharge_rows = [r for r in rows if not r["charging"]]
    charging_rows = [r for r in rows if r["charging"]]
    charging_segments: list[float] = []
    charge_group: list[dict[str, Any]] = []
    for row in rows:
        if row["charging"]:
            charge_group.append(row)
        else:
            if charge_group:
                charging_segments.append(max(0.0, (charge_group[-1]["unix_time"] - charge_group[0]["unix_time"]) / 3600.0))
                charge_group = []
    if charge_group:
        charging_segments.append(max(0.0, (charge_group[-1]["unix_time"] - charge_group[0]["unix_time"]) / 3600.0))
    charging_hours = sum(charging_segments)
    interactive_discharge = [r for r in discharge_rows if r["interactive"]]
    idle_discharge = [r for r in discharge_rows if not r["interactive"]]

    total_discharge_h = sum(s["duration_h"] for s in discharge_segments)
    total_discharge_drop = sum(s["cap_drop"] for s in discharge_segments)
    total_discharge_mAh = sum(s["counter_mAh"] for s in discharge_segments)
    total_discharge_screen_h = sum(s["screen_on_h"] for s in discharge_segments)

    auto_rows = [r for r in rows if r["auto_started"]]
    active_rows = [r for r in rows if r["active"]]
    manual_active_rows = [r for r in active_rows if not r["auto_started"]]
    cap_rises = sum(
        1 for a, b in zip(rows, rows[1:]) if b["cap"] > a["cap"] and not b["charging"]
    )
    low_rows = [r for r in discharge_rows if r["cap"] <= 30]
    low_active = [r for r in low_rows if r["active"]]
    active_minute_values = [r["elapsed_minutes"] for r in active_rows]
    active_hours_measured = (
        max(0.0, (max(active_minute_values) - min(active_minute_values)) / 60.0)
        if active_minute_values
        else 0.0
    )

    screen_on_h_total = (
        last["screen_on_ms"] / 3_600_000.0
        if last["screen_on_ms"] >= first["screen_on_ms"]
        else 0.0
    )
    result.update(
        {
            "rows": len(rows),
            "first_time": first["unix_time"],
            "last_time": last["unix_time"],
            "duration_h": round(duration_h, 4),
            "first_cap": first["cap"],
            "last_cap": last["cap"],
            "first_charge_counter": first["charge_counter"],
            "last_charge_counter": last["charge_counter"],
            "cap_change": first["cap"] - last["cap"],
            "counter_change_mAh": round(
                (first["charge_counter"] - last["charge_counter"]) / 1000.0, 3
            ),
            "charging_rows": len(charging_rows),
            "charging_hours": round(charging_hours, 4),
            "charging_segments": len(charging_segments),
            "discharge_rows": len(discharge_rows),
            "discharge_segments": len(discharge_segments),
            "discharge_hours": round(total_discharge_h, 4),
            "discharge_cap_drop": total_discharge_drop,
            "discharge_counter_mAh": round(total_discharge_mAh, 3),
            "discharge_screen_hours": round(total_discharge_screen_h, 4),
            "screen_on_hours_total": round(screen_on_h_total, 4),
            "unlocks_total": last["unlocks"],
            "unlocks_delta": last["unlocks"] - first["unlocks"],
            "active_rows": len(active_rows),
            "auto_started_rows": len(auto_rows),
            "auto_started_first_cap": auto_rows[0]["cap"] if auto_rows else None,
            "auto_started_first_start_level": auto_rows[0]["start_level"] if auto_rows else None,
            "manual_active_rows": len(manual_active_rows),
            "cap_rises_rows": cap_rises,
            "active_hours": round(active_hours_measured, 3),
            "low_zone_rows": len(low_rows),
            "low_zone_active_rows": len(low_active),
            "mAh_per_discharge_hour": (
                round(total_discharge_mAh / total_discharge_h, 2)
                if total_discharge_h > 0
                else None
            ),
            "pct_per_discharge_hour": (
                round(total_discharge_drop / total_discharge_h, 3)
                if total_discharge_h > 0
                else None
            ),
            "mAh_per_screen_hour": (
                round(total_discharge_mAh / total_discharge_screen_h, 2)
                if total_discharge_screen_h > 0
                else None
            ),
            "screen_on_share_discharge": (
                round(total_discharge_screen_h / total_discharge_h, 4)
                if total_discharge_h > 0
                else None
            ),
            "mean_current_mA_discharge": (
                round(t, 2) if (t := current_magnitude(discharge_rows)) is not None else None
            ),
            "mean_current_mA_screen_on": (
                round(t, 2)
                if (t := current_magnitude(interactive_discharge)) is not None
                else None
            ),
            "mean_current_mA_screen_off": (
                round(t, 2) if (t := current_magnitude(idle_discharge)) is not None else None
            ),
            "max_gap_s": max(gaps) if gaps else 0,
            "gap_over_15min": sum(1 for g in gaps if g > 900),
            "brightness_values": sorted({r["brightness"] for r in rows}),
            "timeout_values": sorted({r["timeout"] for r in rows}),
            "brightness_mode_values": sorted({r["brightness_mode"] for r in rows}),
            "low_zone": low_zone(rows, arm_of(label)),
            "segments": discharge_segments,
        }
    )
    if duration_h <= 0:
        result["errors"].append("zero duration")
    if not charging_rows and first["cap"] == last["cap"] and duration_h > 1:
        result["errors"].append("cap never moved over >1 h; check mock battery")
    if charging_rows:
        result["errors"].append(
            f"{len(charging_rows)} charging row(s): mid-run charging; repeat the day"
        )
    if first["cap"] < 95:
        result["errors"].append(f"start cap {first['cap']}% < 95%")
    if duration_h < 23 and last["cap"] > 10:
        result["errors"].append(
            f"duration {duration_h:.2f} h < 23 h and end cap {last['cap']}% > 10%"
        )
    arm = arm_of(label)
    if arm == "A":
        if active_rows:
            result["errors"].append(
                f"arm A has {len(active_rows)} active Power Mode row(s); baseline must have Power Mode off"
            )
        if auto_rows:
            result["errors"].append("arm A has auto-started rows; baseline must have Power Mode off")
    elif arm == "B":
        if not auto_rows:
            result["errors"].append(
                "arm B never auto-started; no treatment this day — repeat the day"
            )
        else:
            levels = sorted({r["start_level"] for r in auto_rows})
            if levels != [30]:
                result["errors"].append(
                    f"arm B auto-start start_level={levels} (must be exactly 30%)"
                )
        if manual_active_rows:
            result["errors"].append(
                f"arm B has {len(manual_active_rows)} non-auto active row(s); only automatic 30% starts are allowed"
            )
    result["valid"] = not result["errors"]
    return result


def _segment(rows: list[dict[str, Any]]) -> dict[str, Any]:
    first, last = rows[0], rows[-1]
    duration_h = (last["unix_time"] - first["unix_time"]) / 3600.0
    cap_drop = first["cap"] - last["cap"]
    counter_mAh = (first["charge_counter"] - last["charge_counter"]) / 1000.0
    screen_on_h = max(0.0, (last["screen_on_ms"] - first["screen_on_ms"]) / 3_600_000.0)
    active_rows = [r for r in rows if r["active"]]
    active_minutes = [r["elapsed_minutes"] for r in active_rows]
    active_hours = (
        max(0.0, (max(active_minutes) - min(active_minutes)) / 60.0)
        if active_minutes
        else 0.0
    )
    return {
        "start_time": first["unix_time"],
        "end_time": last["unix_time"],
        "start_cap": first["cap"],
        "end_cap": last["cap"],
        "cap_drop": cap_drop,
        "duration_h": round(duration_h, 4),
        "counter_mAh": round(counter_mAh, 3),
        "screen_on_h": round(screen_on_h, 4),
        "unlocks": last["unlocks"] - first["unlocks"],
        "active_hours": round(active_hours, 3),
        "mean_current_mA": (
            round(t, 2)
            if (t := current_magnitude(rows)) is not None
            else None
        ),
    }


def arm_of(label: str) -> str:
    return label[:1].upper() if label else "?"


def summarize_arm(files: list[dict[str, Any]]) -> dict[str, Any]:
    valid = [f for f in files if f.get("valid")]
    metrics = [
        "duration_h",
        "discharge_hours",
        "discharge_cap_drop",
        "discharge_counter_mAh",
        "discharge_screen_hours",
        "screen_on_hours_total",
        "unlocks_total",
        "mAh_per_discharge_hour",
        "pct_per_discharge_hour",
        "mAh_per_screen_hour",
        "mean_current_mA_discharge",
        "mean_current_mA_screen_on",
        "mean_current_mA_screen_off",
        "low_zone_rows",
        "low_zone_active_rows",
        "auto_started_rows",
    ]
    out: dict[str, Any] = {
        "days": len(valid),
        "invalid_days": len(files) - len(valid),
        "metrics": {},
    }
    for key in metrics:
        vals = [f[key] for f in valid if f.get(key) is not None]
        if vals:
            out["metrics"][key] = {
                "mean": round(statistics.fmean(vals), 3),
                "min": round(min(vals), 3),
                "max": round(max(vals), 3),
                "values": [round(v, 3) for v in vals],
            }
    return out


def report(directory: str) -> dict[str, Any]:
    paths = sorted(glob.glob(os.path.join(directory, "daily_*_sys.csv")))
    files = [analyze_file(p) for p in paths]
    arms: dict[str, list[dict[str, Any]]] = {}
    for item in files:
        arms.setdefault(arm_of(item["label"]), []).append(item)
    summaries = {arm: summarize_arm(items) for arm, items in sorted(arms.items())}
    comparison: dict[str, Any] = {}
    if "A" in summaries and "B" in summaries:
        a = summaries["A"]["metrics"]
        b = summaries["B"]["metrics"]
        for key in sorted(set(a) & set(b)):
            av, bv = a[key]["mean"], b[key]["mean"]
            if key in ("mAh_per_discharge_hour", "pct_per_discharge_hour", "mean_current_mA_discharge",
                       "mean_current_mA_screen_on", "mean_current_mA_screen_off", "mAh_per_screen_hour"):
                delta = None if av == 0 else round((bv - av) / av * 100.0, 2)
                comparison[key] = {"a_mean": av, "b_mean": bv, "b_minus_a_pct": delta}
            else:
                comparison[key] = {"a_mean": av, "b_mean": bv}
    minimum_days_met = (
        summaries.get("A", {}).get("days", 0) >= 2
        and summaries.get("B", {}).get("days", 0) >= 2
    )
    return {
        "directory": directory,
        "files": files,
        "arms": summaries,
        "primary_low_zone": compare_low_zone(files),
        "comparison": comparison,
        "minimum_days_met": minimum_days_met,
        "valid_days_A": summaries.get("A", {}).get("days", 0),
        "valid_days_B": summaries.get("B", {}).get("days", 0),
    }


def fmt(value: Any) -> str:
    if value is None:
        return "—"
    if isinstance(value, float):
        return f"{value:.2f}"
    return str(value)


def print_markdown(data: dict[str, Any]) -> None:
    print("# Daily-use A/B summary\n")
    print(f"Directory: `{data['directory']}`\n")
    print("## Per-day files\n")
    print("| Label | Valid | Rows | Duration h | Discharge h | Screen-on h | Unlocks | Discharge mAh | mAh/discharge h | %/discharge h | Mean mA (on/off) | Low-zone rows (active) | Auto-start rows | Max gap s |")
    print("|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|")
    for f in data["files"]:
        if not f.get("rows"):
            print(f"| {f['label']} | NO | {len(f['errors'])} errors | — | — | — | — | — | — | — | — | — | — | — |")
            continue
        on = fmt(f.get("mean_current_mA_screen_on"))
        off = fmt(f.get("mean_current_mA_screen_off"))
        print(
            f"| {f['label']} | {'yes' if f.get('valid') else 'NO'} | {f.get('rows')} | "
            f"{fmt(f.get('duration_h'))} | {fmt(f.get('discharge_hours'))} | "
            f"{fmt(f.get('screen_on_hours_total'))} | {fmt(f.get('unlocks_total'))} | "
            f"{fmt(f.get('discharge_counter_mAh'))} | {fmt(f.get('mAh_per_discharge_hour'))} | "
            f"{fmt(f.get('pct_per_discharge_hour'))} | {on} / {off} | "
            f"{fmt(f.get('low_zone_rows'))} ({fmt(f.get('low_zone_active_rows'))}) | "
            f"{fmt(f.get('auto_started_rows'))} | {fmt(f.get('max_gap_s'))} |"
        )
    print("\n## Primary result: drain from 30% to 10%\n")
    print("| Label | Usable | Range | Hours | mAh | mAh/h | Screen-on share | Power Mode active | Notes |")
    print("|---|---|---|---:|---:|---:|---:|---:|---|")
    for f in data["files"]:
        z = f.get("low_zone") or {"usable": False, "notes": ["no usable rows"]}
        usable = bool(f.get("valid") and z["usable"])
        notes = list(z["notes"]) + ([] if f.get("valid") else ["day not valid"])
        if "hours" in z:
            cells = (
                f"{z['start_cap']}→{z['end_cap']}% | {fmt(z['hours'])} | {fmt(z['mAh'])} | "
                f"{fmt(z['mAh_per_hour'])} | {z['screen_on_share']:.0%} | {z['active_share']:.0%}"
            )
        else:
            cells = "— | — | — | — | — | —"
        print(f"| {f['label']} | {'yes' if usable else 'NO'} | {cells} | {'; '.join(notes) or '—'} |")
    primary = data["primary_low_zone"]
    print(f"\n**{primary['status']}** (usable days: A={primary['days_A']}, B={primary['days_B']})")
    if "drain_change_pct" in primary:
        print(
            f"\nB vs A drain: {primary['drain_change_pct']:+.1f}% "
            f"({fmt(primary['mAh_per_hour_B'])} vs {fmt(primary['mAh_per_hour_A'])} mAh/h); "
            f"screen-on share A {primary['screen_on_share_A']:.0%}, B {primary['screen_on_share_B']:.0%}, "
            f"spread across days {primary['screen_share_spread']:.0%}."
        )
    print("\n## Secondary: whole-day arm summary (mean of valid days)\n")
    print("| Metric | Arm A (Power Mode off) | Arm B (auto-start at 30%) | B vs A |")
    print("|---|---:|---:|---:|")
    arms = data["arms"]
    all_keys = sorted(
        set(arms.get("A", {}).get("metrics", {})) | set(arms.get("B", {}).get("metrics", {}))
    )
    for key in all_keys:
        a = arms.get("A", {}).get("metrics", {}).get(key, {})
        b = arms.get("B", {}).get("metrics", {}).get(key, {})
        comp = data["comparison"].get(key, {})
        delta = comp.get("b_minus_a_pct")
        delta_text = f"{delta:+.1f}%" if isinstance(delta, (int, float)) else "—"
        print(
            f"| {key} | {fmt(a.get('mean'))} (n={len(a.get('values', []))}) | "
            f"{fmt(b.get('mean'))} (n={len(b.get('values', []))}) | {delta_text} |"
        )
    print("\n## Validation notes\n")
    any_issue = False
    for f in data["files"]:
        notes = list(f.get("errors") or [])
        if f.get("gap_over_15min"):
            notes.append(f"{f['gap_over_15min']} gap(s) >15 min (expected when asleep)")
        if notes:
            any_issue = True
            print(f"- **{f['label']}** ({'VALID' if f.get('valid') else 'NOT VALID'}): " + "; ".join(notes))
    if not any_issue:
        print("- No structural errors.")
    print(
        f"- Valid days: A={data['valid_days_A']}, B={data['valid_days_B']}; "
        f"minimum 2 per arm: {'MET' if data['minimum_days_met'] else 'NOT MET'}."
    )
    print(
        "- This is descriptive data only: real days differ in usage. Report screen-on time, "
        "unlocks, discharge hours and charging segments with every result; do not claim a "
        "general 10-hour guarantee."
    )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="cmd", required=True)
    p_val = sub.add_parser("validate", help="validate one CSV file")
    p_val.add_argument("file")
    p_val.add_argument("--min-hours", type=float, default=0.0)
    p_rep = sub.add_parser("report", help="summarize all daily_*_sys.csv in a directory")
    p_rep.add_argument("directory")
    p_rep.add_argument("--json", action="store_true")
    args = parser.parse_args()

    if args.cmd == "validate":
        item = analyze_file(args.file)
        if args.min_hours and item.get("duration_h", 0) < args.min_hours:
            item.setdefault("errors", []).append(
                f"duration {item.get('duration_h')} h < required {args.min_hours} h"
            )
            item["valid"] = False
        print(json.dumps({k: v for k, v in item.items() if k != "segments"}, indent=2))
        return 0 if item["valid"] else 1

    data = report(args.directory)
    if args.json:
        print(json.dumps(data, indent=2))
    else:
        print_markdown(data)
    return 0 if any(f.get("valid") for f in data["files"]) else 1


if __name__ == "__main__":
    sys.exit(main())
