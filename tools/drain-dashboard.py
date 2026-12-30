#!/usr/bin/env python3
"""QuickRecharge matched 10-hour A/B drain monitor (read-only local dashboard).

Serves a small web UI + JSON API on port 8787. It only observes: the systemd
drain orchestrator, its log, the phone via adb, and the live drain CSV on the
phone. It never starts, stops, or changes the drain test.
"""
from __future__ import annotations

import argparse
import csv
import fcntl
import json
import os
import re
import statistics
import subprocess
import threading
import time
from collections import Counter, deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ADB = "/home/kevin/.cache/platform-tools-dl/platform-tools/adb"
SERIAL = "192.168.0.149:5555"
_last_adb_restart = 0.0
QR_DIR = "/home/kevin/.config/quickrecharge"
LOG_PATH = f"{QR_DIR}/drain_ab.log"
ACTIVE_PATH = f"{QR_DIR}/drain_active"
ORIG_PATH = f"{QR_DIR}/drain_orig_settings.txt"
OUT_DIR = os.environ.get("QR_DRAIN_OUT", "/home/kevin/battery-optimisation/measurements/2026-12-29")
A_DIR = os.environ.get("QR_DRAIN_A_DIR", "/home/kevin/battery-optimisation/measurements/2026-12-27")
HISTORY_PATH = os.environ.get("QR_DRAIN_HISTORY", f"{QR_DIR}/drain_dashboard_history_2026-12-29.jsonl")
ADB_LOCK_PATH = f"{QR_DIR}/adb_recover.lock"
PHONE_DIR = "/sdcard/Android/data/com.optimizer/files"
CHG_NODE = "/sys/devices/platform/charger-manager/tran_aichg_disable_charger"
FULL_UAH = 5_000_000
TARGET_SEC = 36_000
UNIT = "quickrecharge-drain.service"

CSV_FIELDS = [
    "t", "cap", "cc", "cur", "v", "temp", "status",
    "brightness", "brightness_mode", "timeout", "interactive",
    "policy", "active", "charging", "recent",
]

STATE_LOCK = threading.RLock()
WAKE = threading.Event()
STATE = {
    "started": time.time(),
    "phone": {"online": False},
    "last_good_phone": None,
    "phone_down_since": 0.0,
    "phone_fail_count": 0,
    "service": {"state": "unknown", "sub": "unknown"},
    "log": {"lines": [], "segment": [], "mtime": 0},
    "history": deque(maxlen=6000),
    "runs": {
        "A": {"rows": [], "done": None, "host_mtime": 0.0, "phone_loaded": False},
        "B": {"rows": [], "done": None, "host_mtime": 0.0, "phone_loaded": False},
    },
    "orig": {},
    "last_phone_poll": 0.0,
    "last_phone_error": "",
}


def run_cmd(args, timeout=20, input_text=None):
    try:
        return subprocess.run(
            args,
            input=input_text,
            capture_output=True,
            text=True,
            timeout=timeout,
        )
    except Exception as exc:  # noqa: BLE001
        class R:
            stdout = ""
            stderr = str(exc)
            returncode = 1
        return R()


def read_tail(path, max_bytes=262144):
    try:
        size = os.path.getsize(path)
        with open(path, "rb") as f:
            if size > max_bytes:
                f.seek(size - max_bytes)
                f.readline()
            return f.read().decode("utf-8", "replace")
    except OSError:
        return ""


def read_small(path):
    try:
        with open(path, encoding="utf-8", errors="replace") as f:
            return f.read().strip()
    except OSError:
        return ""


def load_history():
    try:
        with open(HISTORY_PATH, encoding="utf-8", errors="replace") as f:
            lines = f.readlines()[-5900:]
        pts = []
        for ln in lines:
            try:
                o = json.loads(ln)
                if isinstance(o.get("t"), (int, float)) and isinstance(o.get("cc"), int):
                    pts.append({"t": o["t"], "cc": o["cc"], "level": o.get("level")})
            except (ValueError, TypeError):
                continue
        with STATE_LOCK:
            STATE["history"] = deque(pts[-5900:], maxlen=6000)
    except OSError:
        pass


def append_history(t, cc, level):
    try:
        with open(HISTORY_PATH, "a", encoding="utf-8") as f:
            f.write(json.dumps({"t": t, "cc": cc, "level": level}) + "\n")
    except OSError:
        pass


def parse_row(parts):
    if len(parts) < 15:
        return None
    try:
        return {
            "t": int(parts[0]),
            "cap": int(parts[1]),
            "cc": int(parts[2]),
            "cur": int(parts[3]),
            "v": int(parts[4]),
            "temp": int(parts[5]),
            "status": parts[6].strip(),
            "brightness": int(parts[7]),
            "brightness_mode": int(parts[8]),
            "timeout": int(parts[9]),
            "interactive": parts[10].strip().lower() == "true",
            "policy": parts[11].strip(),
            "active": parts[12].strip().lower() == "true",
            "charging": parts[13].strip().lower() == "true",
            "recent": int(parts[14]),
        }
    except (ValueError, IndexError):
        return None


def parse_csv_text(text):
    rows = []
    last_t = -1
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("unix_time"):
            continue
        row = parse_row(line.split(","))
        if row and row["t"] > last_t:
            rows.append(row)
            last_t = row["t"]
    return rows


def summarize(rows):
    if not rows:
        return None
    t0, t1 = rows[0]["t"], rows[-1]["t"]
    dur_min = (t1 - t0) / 60.0
    cur = [r["cur"] / 1000.0 for r in rows if r["cur"] != 0]
    mean_signed = sum(cur) / len(cur) if cur else 0.0
    median = statistics.median(cur) if cur else 0.0
    sd = statistics.pstdev(cur) if len(cur) > 1 else 0.0
    mean_mag = abs(mean_signed)
    drop_mah = (rows[0]["cc"] - rows[-1]["cc"]) / 1000.0
    cc_rate = drop_mah / dur_min * 60.0 if dur_min > 0 else 0.0
    xs = [(r["t"] - t0) / 60.0 for r in rows]
    ys = [r["cc"] / 1000.0 for r in rows]
    mx = sum(xs) / len(xs)
    my = sum(ys) / len(ys)
    den = sum((x - mx) ** 2 for x in xs)
    slope = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / den if den else 0.0
    policies = Counter(r["policy"] for r in rows)
    statuses = Counter(r["status"] for r in rows)
    active_rows = sum(1 for r in rows if r["active"])
    charging_rows = sum(1 for r in rows if r["charging"])
    interactive_rows = sum(1 for r in rows if r["interactive"])
    bright = sorted({r["brightness"] for r in rows})
    recent = [r["recent"] for r in rows]
    return {
        "rows": len(rows),
        "duration_s": max(0, t1 - t0),
        "duration_min": round(dur_min, 2),
        "start_t": t0,
        "end_t": t1,
        "cap_start": rows[0]["cap"],
        "cap_end": rows[-1]["cap"],
        "cc_start": rows[0]["cc"],
        "cc_end": rows[-1]["cc"],
        "mean_ma": round(mean_mag, 1),
        "mean_signed_ma": round(mean_signed, 1),
        "median_ma": round(abs(median), 1),
        "sd_ma": round(sd, 1),
        "min_ma": round(abs(min(cur)), 1) if cur else 0.0,
        "max_ma": round(abs(max(cur)), 1) if cur else 0.0,
        "drop_mah": round(drop_mah, 1),
        "cc_rate_ma": round(cc_rate, 1),
        "regression_ma": round(-slope * 60.0, 1),
        "projected_h_current": round(5000.0 / mean_mag, 2) if mean_mag > 0 else None,
        "projected_h_counter": round(5000.0 / cc_rate, 2) if cc_rate > 0 else None,
        "brightness": bright,
        "brightness_mode": sorted({r["brightness_mode"] for r in rows}),
        "timeout": sorted({r["timeout"] for r in rows}),
        "policies": dict(policies),
        "statuses": dict(statuses),
        "active_rows": active_rows,
        "charging_rows": charging_rows,
        "interactive_rows": interactive_rows,
        "recent_min": min(recent),
        "recent_max": max(recent),
        "voltage_start_mv": round(rows[0]["v"] / 1000.0),
        "voltage_end_mv": round(rows[-1]["v"] / 1000.0),
        "temp_start_c": round(rows[0]["temp"] / 10.0, 1),
        "temp_end_c": round(rows[-1]["temp"] / 10.0, 1),
    }


def chart_points(rows, max_points=480):
    if not rows:
        return []
    t0 = rows[0]["t"]
    step = max(1, len(rows) // max_points)
    picked = rows[::step]
    if picked[-1] is not rows[-1]:
        picked.append(rows[-1])
    pts = []
    for r in picked:
        pts.append([
            round((r["t"] - t0) / 60.0, 2),
            round(abs(r["cur"]) / 1000.0, 1),
            round(r["cc"] / 1000.0, 1),
            r["cap"],
        ])
    return pts


def refresh_service():
    r = run_cmd([
        "systemctl", "--user", "show", UNIT,
        "-p", "ActiveState", "-p", "SubState", "-p", "MainPID",
        "-p", "ActiveEnterTimestamp", "-p", "NRestarts",
    ], timeout=5)
    info = {"state": "unknown", "sub": "unknown", "pid": 0, "since": "", "restarts": 0}
    for line in r.stdout.splitlines():
        if "=" not in line:
            continue
        k, v = line.split("=", 1)
        if k == "ActiveState":
            info["state"] = v
        elif k == "SubState":
            info["sub"] = v
        elif k == "MainPID":
            try:
                info["pid"] = int(v)
            except ValueError:
                pass
        elif k == "ActiveEnterTimestamp":
            info["since"] = v
        elif k == "NRestarts":
            try:
                info["restarts"] = int(v)
            except ValueError:
                pass
    info["sentinel"] = os.path.exists(ACTIVE_PATH)
    with STATE_LOCK:
        STATE["service"] = info
    return info


def refresh_log():
    text = read_tail(LOG_PATH)
    lines = [ln for ln in text.splitlines() if ln.strip()]
    start_idx = 0
    for i, ln in enumerate(lines):
        if "=== orchestrator start" in ln:
            start_idx = i
    segment = lines[start_idx:]
    orig = {}
    for ln in read_small(ORIG_PATH).splitlines():
        if "=" in ln:
            k, v = ln.split("=", 1)
            orig[k] = v
    with STATE_LOCK:
        STATE["log"] = {"lines": lines[-120:], "segment": segment, "mtime": os.path.getmtime(LOG_PATH) if os.path.exists(LOG_PATH) else 0}
        STATE["orig"] = orig


def parse_kv_blocks(snap_text):
    blocks = {}
    cur = None
    for line in snap_text.splitlines():
        line = line.rstrip("\r")
        m = re.match(r"@@([A-Z0-9_]+)$", line)
        if m:
            cur = m.group(1)
            blocks[cur] = []
        elif cur is not None:
            blocks[cur].append(line)
    return {k: "\n".join(v).strip() for k, v in blocks.items()}


def recover_adb_server():
    """Reconnect Wi-Fi adb; restart a stale host adb server at most every 2 min."""
    global _last_adb_restart
    try:
        with open(ADB_LOCK_PATH, "w") as lock:
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except OSError:
                return
            state = run_cmd([ADB, "-s", SERIAL, "get-state"], timeout=8).stdout.strip()
            if state == "device":
                return
            run_cmd([ADB, "connect", SERIAL], timeout=10)
            state = run_cmd([ADB, "-s", SERIAL, "get-state"], timeout=8).stdout.strip()
            if state == "device":
                return
            if time.time() - _last_adb_restart < 120:
                return
            _last_adb_restart = time.time()
            run_cmd([ADB, "kill-server"], timeout=8)
            time.sleep(1)
            run_cmd([ADB, "start-server"], timeout=12)
            time.sleep(2)
            run_cmd([ADB, "connect", SERIAL], timeout=10)
    except Exception:  # noqa: BLE001
        pass


def phone_snapshot():
    script = r'''
echo @@CAP; cat /sys/class/power_supply/battery/capacity 2>/dev/null
echo @@CC; cat /sys/class/power_supply/battery/charge_counter 2>/dev/null
echo @@CUR; cat /sys/class/power_supply/battery/current_now 2>/dev/null
echo @@AVG; cat /sys/class/power_supply/battery/current_avg 2>/dev/null
echo @@TTF; cat /sys/class/power_supply/battery/time_to_full_now 2>/dev/null
echo @@TEMP; cat /sys/class/power_supply/battery/temp 2>/dev/null
echo @@STATUS; cat /sys/class/power_supply/battery/status 2>/dev/null
echo @@CHG; cat /sys/devices/platform/charger-manager/tran_aichg_disable_charger 2>/dev/null
echo @@WAKE; dumpsys power 2>/dev/null | grep -m1 -o 'mWakefulness=[A-Za-z]*'
di=$(dumpsys deviceidle 2>/dev/null)
echo @@IDLE; printf '%s\n' "$di" | grep -m1 -o 'mState=[A-Z]*'
echo @@FORCEIDLE; printf '%s\n' "$di" | grep -m1 -o 'mForceIdle=[a-z]*'
echo @@LOCK; settings get secure lock_screen_lock_after_timeout 2>/dev/null
echo @@KEYGUARD; dumpsys window 2>/dev/null | grep -m1 -o 'isKeyguardShowing=[a-z]*'
echo @@ARM; cat /sdcard/Android/data/com.optimizer/files/drain_arm 2>/dev/null
for f in A B; do
  p=/sdcard/Android/data/com.optimizer/files/drain_${f}_sys.csv
  if [ -f "$p" ]; then
    echo "@@ROWS_${f}"; wc -l < "$p"
    echo "@@TAIL_${f}"; tail -n 6 "$p"
  fi
  d=/sdcard/Android/data/com.optimizer/files/drain_${f}_done
  if [ -f "$d" ]; then echo "@@DONE_${f}"; cat "$d"; fi
done
'''
    r = run_cmd([ADB, "-s", SERIAL, "shell", script], timeout=20)
    if r.returncode != 0 or "@@CAP" not in (r.stdout or ""):
        # Any failed snapshot (transport dropped, shell timed out, etc.) gets
        # one immediate reconnect + retry so a brief Wi-Fi/adb hiccup does not
        # flip the dashboard to offline.
        recover_adb_server()
        time.sleep(1)
        r = run_cmd([ADB, "-s", SERIAL, "shell", script], timeout=20)
    if r.returncode != 0 or "@@CAP" not in (r.stdout or ""):
        err = (r.stderr or r.stdout or "adb unavailable").strip().splitlines()
        return {"online": False, "error": err[-1] if err else "adb unavailable"}
    b = parse_kv_blocks(r.stdout)

    def num(key):
        v = b.get(key, "").strip().split("\n")[0]
        try:
            return int(float(v))
        except (ValueError, TypeError):
            return None

    def first(key):
        lines = [x for x in b.get(key, "").splitlines() if x.strip()]
        return lines[0].strip() if lines else ""

    rows = {}
    tails = {}
    done = {}
    for label in ("A", "B"):
        try:
            rows[label] = max(0, int(first(f"ROWS_{label}")) - 1) if first(f"ROWS_{label}") else 0
        except ValueError:
            rows[label] = 0
        tail_lines = [ln for ln in b.get(f"TAIL_{label}", "").splitlines() if ln.startswith(tuple("0123456789"))]
        tails[label] = tail_lines
        done[label] = b.get(f"DONE_{label}", "").strip() or None
    snap = {
        "online": True,
        "t": time.time(),
        "cap": num("CAP"),
        "cc": num("CC"),
        "cur_ua": num("CUR"),
        "avg_ua": num("AVG"),
        "ttf_s": num("TTF"),
        "temp_raw": num("TEMP"),
        "status": first("STATUS"),
        "chg_node": first("CHG"),
        "wake": first("WAKE").replace("mWakefulness=", ""),
        "idle": first("IDLE").replace("mState=", ""),
        "force_idle": first("FORCEIDLE").replace("mForceIdle=", ""),
        "lock_timeout": first("LOCK"),
        "keyguard": first("KEYGUARD").replace("isKeyguardShowing=", ""),
        "arm": first("ARM"),
        "rows": rows,
        "tails": tails,
        "done": done,
    }
    return snap


def fetch_phone_csv(label):
    r = run_cmd([ADB, "-s", SERIAL, "exec-out", "cat", f"{PHONE_DIR}/drain_{label}_sys.csv"], timeout=35)
    if r.returncode != 0:
        return None
    rows = parse_csv_text(r.stdout or "")
    return rows if rows else None


def run_base_dir(label):
    return A_DIR if label == "A" else OUT_DIR


def update_runs(snap):
    with STATE_LOCK:
        for label in ("A", "B"):
            cache = STATE["runs"][label]
            base = run_base_dir(label)
            host = f"{base}/drain_{label}_sys.csv"
            done_host = f"{base}/drain_{label}_done"
            if os.path.exists(host):
                mtime = os.path.getmtime(host)
                if cache["host_mtime"] != mtime:
                    txt = read_tail(host, max_bytes=4_000_000)
                    rows = parse_csv_text(txt)
                    if rows:
                        cache["rows"] = rows
                        cache["host_mtime"] = mtime
                        cache["phone_loaded"] = False
                    cache["done"] = read_small(done_host) or cache.get("done")
            if snap.get("online"):
                if snap.get("done", {}).get(label):
                    cache["done"] = snap["done"][label]
                n = snap.get("rows", {}).get(label, 0)
                if n > 0 and not os.path.exists(host):
                    if not cache["rows"] and not cache["phone_loaded"]:
                        rows = fetch_phone_csv(label)
                        if rows:
                            cache["rows"] = rows
                            cache["phone_loaded"] = True
                    else:
                        tail_lines = snap.get("tails", {}).get(label, [])
                        tail_rows = []
                        for ln in tail_lines:
                            row = parse_row(ln.split(","))
                            if row:
                                tail_rows.append(row)
                        if tail_rows:
                            last_t = cache["rows"][-1]["t"] if cache["rows"] else -1
                            for row in tail_rows:
                                if row["t"] > last_t:
                                    cache["rows"].append(row)
                                    last_t = row["t"]
            if cache["rows"] and not (snap.get("online") and snap.get("rows", {}).get(label, 0) > 0):
                pass


def build_charge_rate():
    with STATE_LOCK:
        hist = list(STATE["history"])
    if len(hist) < 2:
        return None, []
    now_t, now_cc = hist[-1]["t"], hist[-1]["cc"]
    old = None
    for h in reversed(hist):
        if now_t - h["t"] >= 180:
            old = h
            break
    rate = None
    if old is not None and old["cc"] is not None and now_cc is not None:
        dt = now_t - old["t"]
        if dt >= 150:
            rate = (now_cc - old["cc"]) * 3.6 / dt
    pts = []
    t0 = hist[0]["t"]
    step = max(1, len(hist) // 300)
    for h in hist[::step]:
        if h["cc"] is None:
            continue
        pts.append([
            round((h["t"] - t0) / 60.0, 2),
            round(h["cc"] / 1000.0, 1),
            h["level"],
        ])
    if hist and (not pts or pts[-1][0] != round((hist[-1]["t"] - t0) / 60.0, 2)):
        h = hist[-1]
        if h["cc"] is not None:
            pts.append([round((h["t"] - t0) / 60.0, 2), round(h["cc"] / 1000.0, 1), h["level"]])
    return rate, pts


def parse_segment(segment, service):
    """Return phase code, label, error line and key indices from orchestrator log."""
    text = "\n".join(segment)
    has = lambda s: s in text
    last_line = segment[-1] if segment else ""
    # If both host-side run files are present and Run B's log reached its
    # duration stop, treat the test as complete even when a late Wi-Fi adb drop
    # forced the pull/cleanup to be finished by hand after the orchestrator
    # aborted (the raw files are the source of truth, not the tail error line).
    host_files_complete = all(
        os.path.exists(f"{run_base_dir(label)}/drain_{label}_{name}")
        for label in ("A", "B") for name in ("sys.csv", "done")
    )
    finished_b = has("drain B finished:") or host_files_complete
    complete = (
        has("=== orchestrator finished ===")
        or has("=== orchestrator finished (resumed B) ===")
        or (finished_b and host_files_complete)
    )
    armed_b = has("armed B:") or has("resume: phone reports drain_arm='B")
    armed_a = has("armed A:") or has("resume: phone reports drain_arm='A")
    level100 = has("> = 100") or has(">= 100")
    finished_a = has("drain A finished:") or has("Run A already completed and validated") or has("validate A: rows=")
    reused_a = has("Run A already completed and validated")
    skipped_topup = has("without topping up") or has("starting from current level")
    arming_b = has("B: UI confirms Session running") or has("drain B discharge check:") or has("drain B NOT DISCHARGING")
    online = has("online via adb")
    err_patterns = [
        "NOT DISCHARGING", "TIMEOUT waiting", "phone is locked",
        "did not start", "not active in CSV", "not available via adb",
        "unknown drain_arm", "aborting", "INVALID", "failed validation",
        "orchestrator aborted",
    ]
    errors = [ln for ln in segment if any(p in ln for p in err_patterns)]
    err_line = errors[-1] if errors else ""
    active = service.get("state") == "active"
    if complete:
        code = "complete"
    elif not os.path.exists(ACTIVE_PATH) and not active:
        code = "error" if err_line else "idle"
    elif not active:
        code = "waiting_restart"
    elif armed_b:
        code = "run_b"
    elif arming_b:
        code = "arming_b"
    elif finished_a:
        code = "charging_b"
    elif armed_a:
        code = "run_a"
    elif online and level100:
        code = "arming_a"
    elif online:
        code = "charging_a"
    elif has("waiting for phone"):
        code = "waiting_phone"
    else:
        code = "starting"
    return {
        "code": code,
        "error": "" if code == "complete" else err_line,
        "start_ts": segment[0][:19] if segment else "",
        "last_line": last_line,
        "has_armed_a": armed_a,
        "has_armed_b": armed_b,
        "finished_a": finished_a,
        "finished_b": finished_b,
        "arming_b": arming_b,
        "online": online,
        "reused_a": reused_a,
        "skipped_topup": skipped_topup,
    }


PHASES = {
    "starting": ("Starting", "Orchestrator is starting", "Preparing the phone connection and settings.", "muted", 0),
    "waiting_phone": ("Waiting for phone", "Phone not visible over adb", "The orchestrator checks for the phone every 20 seconds and starts automatically when it appears.", "orange", 0),
    "waiting_restart": ("Waiting for phone", "Service restarting", "The host service is restarting and will reconnect automatically.", "orange", 0),
    "charging_a": ("Charging for Run A", "Topping up to 100% before baseline", "Phone is in forced deep idle with screen off for maximum USB charging current.", "lime", 0),
    "arming_a": ("Starting Run A", "100% reached — arming baseline logger", "Unlocking, opening QuickRecharge and disabling hardware charging through sysfs.", "lime", 0),
    "run_a": ("Run A — Power Mode OFF", "Baseline 10-hour drain", "Screen wake-lock logger at brightness 220; Power Mode is off.", "orange", 1),
    "charging_b": ("Recharging for Run B", "Topping up to 100% after Run A", "Run A results are being pulled, then the phone recharges in forced deep idle.", "lime", 2),
    "arming_b": ("Starting Run B", "100% reached — starting Power Mode", "Opening QuickRecharge and tapping START POWER MODE NOW.", "lime", 2),
    "run_b": ("Run B — Power Mode ON", "Power Mode 10-hour drain", "Power Mode clamps brightness and trims background processes.", "lime", 3),
    "complete": ("Test complete", "Both 10-hour runs finished", "CSV files were pulled and the phone was restored to its original settings.", "lime", 4),
    "error": ("Attention needed", "Orchestrator stopped", "Check the log below; the phone may still be resting in its last restored state.", "red", -1),
    "idle": ("Idle", "No drain test armed", "The orchestrator service is not running a test right now.", "muted", -1),
}


def format_phone(raw, rate):
    phone = dict(raw)
    if phone.get("online"):
        cc = phone.get("cc")
        phone["cc_ah"] = round(cc / 1_000_000, 3) if isinstance(cc, int) else None
        phone["percent_cc"] = round(cc / FULL_UAH * 100, 1) if isinstance(cc, int) else None
        phone["cur_ma"] = round(phone["cur_ua"] / 1000.0, 1) if isinstance(phone.get("cur_ua"), int) else None
        phone["avg_ma"] = round(phone["avg_ua"] / 1000.0, 1) if isinstance(phone.get("avg_ua"), int) else None
        ttf = phone.get("ttf_s")
        raw_status = (phone.get("status") or "").strip()
        cur_ua = phone.get("cur_ua")
        discharging = phone.get("chg_node") == "1" or (isinstance(cur_ua, int) and cur_ua < -20000)
        if discharging:
            phone["status"] = "Discharging"
            phone["charging"] = False
        else:
            phone["charging"] = raw_status.lower() in ("charging", "full")
        phone["gauge_eta_s"] = ttf if phone["charging"] and isinstance(ttf, int) and ttf > 0 else None
        phone["temp_c"] = round(phone["temp_raw"] / 10.0, 1) if isinstance(phone.get("temp_raw"), int) else None
        phone["charge_rate_ma"] = round(rate, 1) if rate is not None else None
    else:
        phone.setdefault("error", "adb unavailable")
    return phone


def build_payload():
    with STATE_LOCK:
        snap = dict(STATE["phone"])
        last_good = dict(STATE["last_good_phone"]) if STATE.get("last_good_phone") else None
        down_since = STATE.get("phone_down_since", 0.0)
        fail_count = STATE.get("phone_fail_count", 0)
        service = dict(STATE["service"])
        log_lines = list(STATE["log"]["lines"])
        segment = list(STATE["log"]["segment"])
        orig = dict(STATE["orig"])
        runs_rows = {k: list(STATE["runs"][k]["rows"]) for k in ("A", "B")}
        runs_done = {k: STATE["runs"][k]["done"] for k in ("A", "B")}
        started = STATE["started"]
    now = time.time()
    seg_info = parse_segment(segment, service)
    code = seg_info["code"]
    title, subtitle, detail_default, color, step_idx = PHASES.get(code, PHASES["idle"])
    rate, charge_pts = build_charge_rate()
    phone = format_phone(snap, rate)
    last_good_phone = format_phone(last_good, rate) if last_good else None
    phase = {
        "code": code,
        "title": title,
        "subtitle": subtitle,
        "detail": detail_default,
        "color": color,
        "step_index": step_idx,
        "error": seg_info.get("error", ""),
    }

    # ETA / progress for phase
    eta_seconds = None
    progress = None
    if code in ("charging_a", "charging_b") and phone.get("online"):
        cc = phone.get("cc")
        lvl = phone.get("cap")
        progress = lvl
        if rate and rate > 20 and isinstance(cc, int):
            remaining = max(0, FULL_UAH - cc)
            eta_seconds = int(remaining * 3.6 / rate)
            phase["detail"] = (
                f"Battery {lvl}% ({phone.get('cc_ah')} / 5.0 Ah) charging at ~{rate:.0f} mA. "
                "Forced deep idle is on; screen off."
            )
        elif phone.get("gauge_eta_s"):
            eta_seconds = int(phone["gauge_eta_s"])
            phase["detail"] = (
                f"Battery {lvl}% ({phone.get('cc_ah')} / 5.0 Ah). Fuel gauge estimates "
                f"{eta_seconds/3600:.1f} h to full; confirming with measured charge rate."
            )
        else:
            phase["detail"] = "Battery {lvl}% ({cc} / 5000000 µAh). Measuring charge rate...".format(lvl=lvl, cc=cc)
    elif code == "run_a":
        rows_a = runs_rows["A"]
        if rows_a:
            t0, t1 = rows_a[0]["t"], rows_a[-1]["t"]
            elapsed = max(0, t1 - t0)
            remaining = max(0, TARGET_SEC - elapsed)
            eta_seconds = remaining
            progress = min(100, elapsed / TARGET_SEC * 100)
            phase["detail"] = f"Elapsed {elapsed/60:.1f} min of 600 min. Live CSV rows: {len(rows_a)}."
    elif code == "run_b":
        rows_b = runs_rows["B"]
        if rows_b:
            t0, t1 = rows_b[0]["t"], rows_b[-1]["t"]
            elapsed = max(0, t1 - t0)
            remaining = max(0, TARGET_SEC - elapsed)
            eta_seconds = remaining
            progress = min(100, elapsed / TARGET_SEC * 100)
            bright = ",".join(str(x) for x in sorted({r["brightness"] for r in rows_b}))
            phase["detail"] = (
                f"Elapsed {elapsed/60:.1f} min of 600 min. Live CSV rows: {len(rows_b)}. "
                f"Started at {rows_b[0]['cap']}% · brightness {bright}."
            )
    elif code == "complete":
        progress = 100
    phase["eta_seconds"] = eta_seconds
    phase["progress"] = progress

    # timeline
    step_labels = [
        ("charge_a", "Charge for Run A"),
        ("run_a", "Run A · Power Mode OFF" + (" (reused baseline)" if seg_info.get("reused_a") else "")),
        ("charge_b", "Recharge for Run B" + (" · skipped" if seg_info.get("skipped_topup") else "")),
        ("run_b", "Run B · Power Mode ON"),
        ("results", "Measured results"),
    ]
    timeline = []
    active_idx = phase["step_index"]
    for i, (key, label) in enumerate(step_labels):
        if code == "complete":
            st = "done"
        elif active_idx >= 0:
            st = "done" if i < active_idx else ("active" if i == active_idx else "pending")
        else:
            st = "pending"
        if key == "charge_b" and seg_info.get("skipped_topup") and st == "done":
            st = "skipped"
        p = None
        if key == "charge_a" and phone.get("online"):
            p = phone.get("cap") if code in ("charging_a", "arming_a") else (100 if st == "done" else None)
        elif key == "run_a":
            ra = runs_rows["A"]
            if ra and st in ("active", "done"):
                dur = ra[-1]["t"] - ra[0]["t"]
                p = min(100, dur / TARGET_SEC * 100)
            elif st == "done":
                p = 100
        elif key == "charge_b":
            if st == "skipped":
                p = None
            elif st == "done":
                p = 100
            elif st == "active" and phone.get("online"):
                p = phone.get("cap")
        elif key == "run_b":
            rb = runs_rows["B"]
            if rb and st in ("active", "done"):
                dur = rb[-1]["t"] - rb[0]["t"]
                p = min(100, dur / TARGET_SEC * 100)
            elif st == "done":
                p = 100
        elif key == "results":
            p = 100 if st == "done" else None
        timeline.append({"key": key, "label": label, "state": st, "progress": p})

    # runs summaries + charts
    runs_out = {}
    charts = {"A": [], "B": [], "charge": charge_pts, "meta": {}}
    for label in ("A", "B"):
        rows = runs_rows[label]
        sm = summarize(rows)
        done_text = runs_done.get(label)
        runs_out[label] = {
            "rows": len(rows),
            "done": bool(done_text),
            "done_text": done_text,
            "summary": sm,
            "last_t": rows[-1]["t"] if rows else None,
            "first_t": rows[0]["t"] if rows else None,
        }
        charts[label] = chart_points(rows)
        charts["meta"][label] = {
            "duration_target_s": TARGET_SEC,
            "mean_ma": sm["mean_ma"] if sm else None,
            "cc_rate_ma": sm["cc_rate_ma"] if sm else None,
        }
    active_label = "A" if code == "run_a" else ("B" if code == "run_b" else None)
    active_run = None
    if active_label:
        rows = runs_rows[active_label]
        sm = runs_out[active_label]["summary"]
        elapsed = (rows[-1]["t"] - rows[0]["t"]) if rows else 0
        active_run = {
            "label": active_label,
            "elapsed_s": elapsed,
            "remaining_s": max(0, TARGET_SEC - elapsed),
            "progress": min(100, elapsed / TARGET_SEC * 100) if rows else 0.0,
            "summary": sm,
        }
    comparison = None
    sa, sb = runs_out["A"]["summary"], runs_out["B"]["summary"]
    if sa and sb:
        diff = round(sa["mean_ma"] - sb["mean_ma"], 1)
        pct = round(diff / sa["mean_ma"] * 100, 1) if sa["mean_ma"] else None
        cc_diff = round(sa["cc_rate_ma"] - sb["cc_rate_ma"], 1)
        cc_pct = round(cc_diff / sa["cc_rate_ma"] * 100, 1) if sa["cc_rate_ma"] else None
        comparison = {
            "provisional": not (runs_out["A"]["done"] and runs_out["B"]["done"]),
            "diff_ma": diff,
            "pct": pct,
            "cc_diff_ma": cc_diff,
            "cc_pct": cc_pct,
        }

    payload = {
        "now": now,
        "server_started": started,
        "phase": phase,
        "timeline": timeline,
        "service": service,
        "phone": phone,
        "last_good_phone": last_good_phone,
        "phone_down_since": down_since,
        "phone_fail_count": fail_count,
        "orig_settings": orig,
        "active_run": active_run,
        "runs": runs_out,
        "comparison": comparison,
        "charts": charts,
        "log": log_lines[-60:],
        "segment_info": {k: v for k, v in seg_info.items() if k != "last_line"},
        "log_last": seg_info.get("last_line", ""),
    }
    return payload


def worker_loop():
    last_log_service = 0.0
    while True:
        now = time.time()
        if now - last_log_service >= 3.0:
            try:
                refresh_service()
                refresh_log()
            except Exception:  # noqa: BLE001
                pass
            last_log_service = now
        wait_s = 30.0
        try:
            snap = phone_snapshot()
            cc_now = snap.get("cc") if snap.get("online") and isinstance(snap.get("cc"), int) else None
            added = False
            with STATE_LOCK:
                STATE["last_phone_poll"] = time.time()
                if snap.get("online"):
                    was_down = STATE.get("phone_fail_count", 0)
                    STATE["last_phone_error"] = ""
                    STATE["phone_fail_count"] = 0
                    STATE["phone_down_since"] = 0.0
                    STATE["last_good_phone"] = dict(snap)
                    if was_down:
                        print(
                            "[%s] phone link restored after %d failed poll(s)" % (time.strftime("%F %T"), was_down),
                            flush=True,
                        )
                    if cc_now is not None:
                        hist = STATE["history"]
                        if not hist or snap["t"] - hist[-1]["t"] >= 5:
                            hist.append({
                                "t": snap["t"],
                                "cc": cc_now,
                                "level": snap.get("cap"),
                            })
                            added = True
                else:
                    err = snap.get("error", "offline")
                    if STATE.get("phone_fail_count", 0) == 0:
                        print(
                            "[%s] phone poll failed: %s; retrying every 5s (phone-side logger/guard unaffected)"
                            % (time.strftime("%F %T"), err),
                            flush=True,
                        )
                        STATE["phone_down_since"] = time.time()
                    STATE["phone_fail_count"] = STATE.get("phone_fail_count", 0) + 1
                    STATE["last_phone_error"] = err
                    wait_s = 5.0
                STATE["phone"] = snap
            if added:
                append_history(snap["t"], cc_now, snap.get("cap"))
            update_runs(snap)
        except Exception as exc:  # noqa: BLE001
            with STATE_LOCK:
                if STATE.get("phone_fail_count", 0) == 0:
                    print(
                        "[%s] phone poll exception: %s; retrying every 5s (phone-side logger/guard unaffected)"
                        % (time.strftime("%F %T"), exc),
                        flush=True,
                    )
                    STATE["phone_down_since"] = time.time()
                STATE["phone_fail_count"] = STATE.get("phone_fail_count", 0) + 1
                STATE["phone"] = {"online": False, "error": str(exc)}
            wait_s = 5.0
        WAKE.wait(wait_s)
        WAKE.clear()


HTML_PAGE = r"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>QuickRecharge · Drain Lab</title>
<style>
:root{
  --bg:#070b06; --panel:#0e150b; --panel2:#121b0e; --line:#24331b;
  --lime:#c8ff3d; --lime2:#9fe32d; --orange:#ff8a3d; --red:#ff5b5b;
  --text:#f3f7ec; --muted:#8e9c83; --dim:#65725c;
}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:var(--bg);color:var(--text);font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif;-webkit-font-smoothing:antialiased}
body{
  min-height:100vh;
  background-image:radial-gradient(rgba(200,255,61,.085) 1px,transparent 1.2px),radial-gradient(1200px 600px at 80% -10%,rgba(200,255,61,.08),transparent 60%),radial-gradient(900px 500px at -10% 110%,rgba(255,138,61,.06),transparent 55%);
  background-size:22px 22px,auto,auto;
  background-color:var(--bg);
}
.wrap{max-width:1280px;margin:0 auto;padding:22px 18px 60px}
header{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:18px}
.brand{display:flex;align-items:center;gap:12px}
.logo{width:42px;height:42px;border-radius:12px;background:linear-gradient(145deg,var(--lime),#7fbf18);display:grid;place-items:center;color:#0a1005;font-weight:900;font-size:19px;box-shadow:0 0 24px rgba(200,255,61,.28)}
.brand h1{font-size:18px;margin:0;letter-spacing:.2px}
.brand small{display:block;color:var(--muted);font-weight:600;font-size:11px;letter-spacing:1.6px;margin-top:3px}
.head-right{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.pill{display:inline-flex;align-items:center;gap:8px;padding:7px 12px;border-radius:999px;border:1px solid var(--line);background:rgba(14,21,11,.85);font-size:12px;color:var(--muted);font-weight:600}
.pill.live{color:var(--lime);border-color:rgba(200,255,61,.35)}
.dot{width:8px;height:8px;border-radius:50%;background:var(--lime);box-shadow:0 0 0 0 rgba(200,255,61,.5);animation:pulse 1.8s infinite}
@keyframes pulse{0%{box-shadow:0 0 0 0 rgba(200,255,61,.45)}70%{box-shadow:0 0 0 8px rgba(200,255,61,0)}100%{box-shadow:0 0 0 0 rgba(200,255,61,0)}}
button.btn{appearance:none;border:1px solid var(--line);background:var(--panel2);color:var(--text);border-radius:10px;padding:8px 12px;font-size:12px;font-weight:700;cursor:pointer;transition:.15s}
button.btn:hover{border-color:rgba(200,255,61,.5);color:var(--lime)}
button.btn.on{border-color:rgba(200,255,61,.45);color:var(--lime)}
button.btn:disabled{opacity:.35;cursor:not-allowed}
.grid{display:grid;gap:14px}
.hero{grid-template-columns:1.55fr 1fr;margin-bottom:14px}
@media(max-width:900px){.hero{grid-template-columns:1fr}}
.card{background:linear-gradient(180deg,rgba(18,27,14,.94),rgba(11,17,8,.94));border:1px solid var(--line);border-radius:16px;padding:18px;position:relative;overflow:hidden}
.card.tight{padding:14px 16px}
.card h2{font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:var(--muted);margin:0 0 12px;font-weight:800}
.phase-title{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:28px;line-height:1.1;font-weight:800;margin-bottom:6px;letter-spacing:-.4px}
.phase-title .swatch{width:10px;height:26px;border-radius:4px;background:var(--lime)}
.phase-sub{color:var(--muted);font-size:14px;margin-bottom:8px;font-weight:600}
.phase-detail{color:var(--text);font-size:14px;opacity:.92;min-height:20px}
.phase-foot{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:16px;color:var(--muted);font-size:12px}
.big-eta{font-size:22px;font-weight:800;color:var(--text);letter-spacing:-.2px}
.big-eta span{font-size:12px;color:var(--muted);font-weight:600;margin-left:4px}
.progress{height:12px;background:#182211;border:1px solid #27361d;border-radius:999px;overflow:hidden;margin:14px 0 4px}
.progress > i{display:block;height:100%;width:0%;background:linear-gradient(90deg,var(--lime2),var(--lime));border-radius:999px;transition:width .6s ease}
.charge-layout{display:flex;gap:16px;align-items:center}
.battery{width:76px;height:130px;border:3px solid rgba(243,247,236,.75);border-radius:14px;position:relative;padding:5px;display:flex;align-items:flex-end;flex-shrink:0}
.battery:after{content:"";position:absolute;top:-9px;left:50%;transform:translateX(-50%);width:24px;height:8px;background:rgba(243,247,236,.75);border-radius:5px 5px 0 0}
.battery .fill{width:100%;border-radius:8px;background:linear-gradient(180deg,var(--lime),var(--lime2));transition:height .6s ease}
.battery .pct{position:absolute;inset:0;display:grid;place-items:center;font-weight:900;font-size:22px;color:#0a1005;text-shadow:0 1px 0 rgba(255,255,255,.25)}
.battery-meta{display:flex;flex-direction:column;gap:6px;min-width:0}
.battery-meta .big{font-size:30px;font-weight:800;letter-spacing:-.5px}
.battery-meta .sub{color:var(--muted);font-size:12px;line-height:1.5}
.timeline{display:grid;grid-template-columns:repeat(5,1fr);gap:8px;margin:4px 0 16px}
@media(max-width:900px){.timeline{grid-template-columns:1fr 1fr}}
.step{border:1px solid var(--line);background:rgba(14,21,11,.75);border-radius:12px;padding:10px 11px;position:relative;min-height:72px}
.step .n{font-size:10px;color:var(--dim);font-weight:800;letter-spacing:1px}
.step .lbl{font-size:12px;font-weight:700;margin-top:3px;line-height:1.3}
.step .st{font-size:10px;text-transform:uppercase;letter-spacing:1px;font-weight:800;margin-top:6px;color:var(--dim)}
.step.done{border-color:rgba(200,255,61,.22)}
.step.done .st{color:var(--lime2)}
.step.active{border-color:rgba(200,255,61,.65);box-shadow:0 0 0 1px rgba(200,255,61,.15),0 0 26px rgba(200,255,61,.09);background:linear-gradient(180deg,rgba(200,255,61,.09),rgba(14,21,11,.8))}
.step.active .st{color:var(--lime)}
.step.skipped .st{color:var(--orange)}
.step .mini{height:4px;background:#1a2513;border-radius:999px;overflow:hidden;margin-top:8px}
.step .mini i{display:block;height:100%;background:var(--lime);border-radius:999px}
.kv-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
@media(max-width:1000px){.kv-grid{grid-template-columns:repeat(2,1fr)}}
@media(max-width:560px){.kv-grid{grid-template-columns:1fr}}
.kv{padding:13px 14px;border-radius:13px;border:1px solid var(--line);background:rgba(10,15,8,.6)}
.kv .k{font-size:10px;letter-spacing:1.2px;text-transform:uppercase;color:var(--muted);font-weight:800}
.kv .v{font-size:23px;font-weight:800;margin-top:5px;letter-spacing:-.3px;font-variant-numeric:tabular-nums}
.kv .s{font-size:11px;color:var(--muted);margin-top:3px}
.kv.good .v{color:var(--lime)}
.kv.warn .v{color:var(--orange)}
.kv.bad .v{color:var(--red)}
.two-col{display:grid;grid-template-columns:1.45fr 1fr;gap:14px;margin-top:14px}
@media(max-width:1000px){.two-col{grid-template-columns:1fr}}
.phone-rows{display:flex;flex-direction:column;gap:8px;font-size:13px}
.prow{display:flex;justify-content:space-between;gap:12px;border-bottom:1px dashed rgba(36,51,27,.85);padding-bottom:7px}
.prow:last-child{border-bottom:0;padding-bottom:0}
.prow span:first-child{color:var(--muted)}
.prow span:last-child{font-weight:700;text-align:right;font-variant-numeric:tabular-nums}
.badge{display:inline-flex;align-items:center;gap:5px;padding:3px 8px;border-radius:999px;font-size:10px;letter-spacing:.6px;text-transform:uppercase;font-weight:800;border:1px solid var(--line);background:#10180c;color:var(--muted)}
.badge.ok{color:var(--lime);border-color:rgba(200,255,61,.35)}
.badge.warn{color:var(--orange);border-color:rgba(255,138,61,.35)}
.badge.bad{color:var(--red);border-color:rgba(255,91,91,.35)}
.chart-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px}
.chart-tabs{display:flex;gap:6px;flex-wrap:wrap}
.chart-tabs button{appearance:none;border:1px solid var(--line);background:#0d140a;color:var(--muted);border-radius:8px;padding:5px 10px;font-size:11px;font-weight:700;cursor:pointer}
.chart-tabs button.active{color:#0a1005;background:var(--lime);border-color:var(--lime)}
.chart-tabs button:disabled{opacity:.3;cursor:not-allowed}
.chart-box{position:relative;width:100%;height:310px}
@media(max-width:700px){.chart-box{height:240px}}
canvas{width:100%;height:100%;display:block;border-radius:10px;background:radial-gradient(rgba(200,255,61,.055) 1px,transparent 1px) 0 0/18px 18px,#080d06;border:1px solid #1b2814}
.tooltip{position:absolute;pointer-events:none;background:#0b1108;border:1px solid rgba(200,255,61,.4);border-radius:9px;padding:8px 10px;font-size:11px;line-height:1.45;color:var(--text);box-shadow:0 10px 30px rgba(0,0,0,.5);display:none;z-index:5;white-space:nowrap}
.legend{display:flex;gap:14px;color:var(--muted);font-size:11px;flex-wrap:wrap;margin-top:8px}
.legend b{color:var(--text)}
table.results{width:100%;border-collapse:collapse;font-size:13px}
table.results th,table.results td{padding:9px 8px;border-bottom:1px solid rgba(36,51,27,.75);text-align:right;font-variant-numeric:tabular-nums}
table.results th:first-child,table.results td:first-child{text-align:left;color:var(--muted);font-weight:600}
table.results tr:last-child td{border-bottom:0}
.result-banner{margin-top:12px;padding:13px 14px;border-radius:12px;border:1px solid rgba(200,255,61,.35);background:rgba(200,255,61,.06);font-size:13px;line-height:1.5}
pre.log{margin:0;max-height:260px;overflow:auto;background:#070b05;border:1px solid #1c2915;border-radius:10px;padding:12px;font-size:11.5px;line-height:1.55;color:#b9c8ae;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;white-space:pre-wrap;word-break:break-word}
.footer{color:var(--dim);font-size:11px;margin-top:20px;line-height:1.6;display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap}
a.dl{color:var(--lime);text-decoration:none;font-weight:700;font-size:12px;border:1px solid rgba(200,255,61,.25);padding:6px 10px;border-radius:8px;background:rgba(200,255,61,.05)}
a.dl:hover{background:rgba(200,255,61,.12)}
a.dl.disabled{opacity:.3;pointer-events:none}
.section-title{font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:var(--muted);font-weight:800;margin:20px 0 10px}
.mini-note{color:var(--muted);font-size:12px;line-height:1.55}
.err{color:var(--red)}
.okc{color:var(--lime)}
.mono{font-variant-numeric:tabular-nums}
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div class="brand">
      <div class="logo">QR</div>
      <div>
        <h1>QuickRecharge · Drain Lab</h1>
        <small>MATCHED 10-HOUR A/B · LIVE MONITOR</small>
      </div>
    </div>
    <div class="head-right">
      <span class="pill live" id="livePill"><span class="dot"></span> <span id="liveText">LIVE</span></span>
      <span class="pill" id="updatedText">updated —</span>
      <button class="btn on" id="autoBtn" title="Toggle auto-refresh">Auto-refresh: ON</button>
      <button class="btn" id="refreshBtn">Refresh now</button>
      <button class="btn" id="copyBtn">Copy summary</button>
    </div>
  </header>

  <div class="grid hero">
    <section class="card">
      <h2>Current phase</h2>
      <div class="phase-title"><span class="swatch" id="phaseSwatch"></span><span id="phaseTitle">Loading…</span></div>
      <div class="phase-sub" id="phaseSub">Connecting to monitor</div>
      <div class="phase-detail" id="phaseDetail">Reading orchestrator status…</div>
      <div class="progress"><i id="phaseBar"></i></div>
      <div class="phase-foot">
        <div><div class="big-eta" id="etaBig">—</div><span id="etaLbl">time remaining in this phase</span></div>
        <div id="phaseErr" class="err"></div>
      </div>
    </section>

    <section class="card">
      <h2>Phone battery</h2>
      <div class="charge-layout">
        <div class="battery" title="Framework battery level"><div class="fill" id="battFill" style="height:0%"></div><div class="pct" id="battPct">—</div></div>
        <div class="battery-meta">
          <div class="big mono" id="chargeAh">—</div>
          <div class="sub" id="chargeSub">charge counter / 5.0 Ah</div>
          <div class="sub" id="chargeRate">rate —</div>
          <div class="sub" id="chargeStatus">—</div>
        </div>
      </div>
    </section>
  </div>

  <div class="timeline" id="timeline"></div>

  <section class="card">
    <div class="chart-head">
      <h2 style="margin:0">Live chart</h2>
      <div class="chart-tabs" id="chartTabs">
        <button data-chart="auto" class="active">Active</button>
        <button data-chart="A">Run A</button>
        <button data-chart="B">Run B</button>
        <button data-chart="charge">Charge</button>
      </div>
    </div>
    <div class="chart-box">
      <canvas id="chart"></canvas>
      <div class="tooltip" id="tooltip"></div>
    </div>
    <div class="legend" id="chartLegend"></div>
  </section>

  <div class="section-title">Live run metrics</div>
  <section class="card tight" id="runCard">
    <div class="kv-grid" id="runStats"></div>
    <div class="mini-note" id="runNote" style="margin-top:12px">Waiting for the active run CSV…</div>
  </section>

  <div class="two-col">
    <section class="card">
      <h2>Measured results — this pair</h2>
      <div id="resultsWrap"><div class="mini-note">No completed run yet. Results appear as soon as rows exist.</div></div>
    </section>
    <section class="card">
      <h2>Phone &amp; orchestrator</h2>
      <div class="phone-rows" id="phoneRows"></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">
        <a class="dl disabled" id="dlA" href="/api/csv/A">Download Run A CSV</a>
        <a class="dl disabled" id="dlB" href="/api/csv/B">Download Run B CSV</a>
      </div>
    </section>
  </div>

  <div class="section-title">Orchestrator log</div>
  <section class="card">
    <pre class="log" id="logBox">Loading…</pre>
  </section>

  <div class="footer">
    <div>Read-only monitor · refreshes from this host · never controls the phone or the test.<br>Local URL: <span class="mono">http://192.168.0.140:8787</span> · on this laptop <span class="mono">http://localhost:8787</span></div>
    <div id="svcFoot"></div>
  </div>
</div>

<script>
const $ = (id) => document.getElementById(id);
let DATA = null;
let AUTO = true;
let selectedChart = "auto";
let chartGeom = null;
let lastFetch = 0;
let fetchInFlight = false;

function fmtDur(sec){
  if (sec === null || sec === undefined || isNaN(sec)) return "—";
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  if (h > 0) return h + "h " + String(m).padStart(2,"0") + "m";
  if (m > 0) return m + "m " + String(s).padStart(2,"0") + "s";
  return s + "s";
}
function fmtMin(m){ return (m === null || m === undefined) ? "—" : Number(m).toFixed(1) + " min"; }
function fmtMaybe(v, suffix=""){ return (v === null || v === undefined) ? "—" : v + suffix; }
function el(tag, cls, text){ const e=document.createElement(tag); if(cls) e.className=cls; if(text!==undefined) e.textContent=text; return e; }

async function fetchStatus(manual){
  if (fetchInFlight) return;
  fetchInFlight = true;
  try {
    const res = await fetch("/api/status?ts=" + Date.now(), {cache:"no-store"});
    if (!res.ok) throw new Error("HTTP " + res.status);
    DATA = await res.json();
    lastFetch = Date.now();
    if (manual) { $("liveText").textContent = "LIVE"; }
    render();
  } catch (e) {
    $("liveText").textContent = "OFFLINE";
    $("livePill").classList.remove("live");
    $("updatedText").textContent = "monitor unreachable";
  } finally {
    fetchInFlight = false;
  }
}

function render(){
  if (!DATA) return;
  const p = DATA.phase, ph = DATA.phone, svc = DATA.service;
  $("livePill").classList.add("live");
  $("liveText").textContent = AUTO ? "LIVE" : "PAUSED";
  const sw = $("phaseSwatch");
  sw.style.background = p.color === "orange" ? "var(--orange)" : (p.color === "red" ? "var(--red)" : (p.color === "muted" ? "#6e7c64" : "var(--lime)"));
  $("phaseTitle").textContent = p.title;
  $("phaseSub").textContent = p.subtitle;
  $("phaseDetail").textContent = p.detail || "";
  $("phaseBar").style.width = (p.progress === null || p.progress === undefined ? 0 : Math.min(100, Math.max(0, p.progress))) + "%";
  $("phaseBar").style.background = p.color === "orange" ? "linear-gradient(90deg,#ff9d55,var(--orange))" : (p.color === "red" ? "var(--red)" : "linear-gradient(90deg,var(--lime2),var(--lime))");
  $("phaseErr").textContent = p.error || "";
  if (p.eta_seconds !== null && p.eta_seconds !== undefined) {
    const elapsed = Math.max(0, (Date.now() - lastFetch)/1000);
    $("etaBig").textContent = fmtDur(Math.max(0, p.eta_seconds - elapsed));
    $("etaLbl").textContent = (p.code === "run_a" || p.code === "run_b") ? "remaining in this 10h run" : "estimated time to 100%";
  } else if (p.code === "complete") {
    $("etaBig").textContent = "DONE"; $("etaLbl").textContent = "both runs complete";
  } else {
    $("etaBig").textContent = "—"; $("etaLbl").textContent = "waiting for stage estimate";
  }

  // battery
  const phShow = ph.online ? ph : (DATA.last_good_phone || null);
  if (phShow) {
    const lvl = phShow.cap ?? 0;
    $("battPct").textContent = lvl + "%";
    $("battFill").style.height = Math.max(0, Math.min(100, lvl)) + "%";
    $("chargeAh").textContent = (phShow.cc_ah !== null && phShow.cc_ah !== undefined) ? phShow.cc_ah.toFixed(3) + " Ah" : "—";
    $("chargeStatus").innerHTML = "";
    if (!ph.online) {
      const lastTime = phShow.t ? new Date(phShow.t * 1000).toLocaleTimeString() : "—";
      $("chargeSub").textContent = "reconnecting · last reading " + lastTime + (ph.error ? " · " + ph.error : "");
      $("chargeRate").textContent = (phShow.cur_ma !== null && phShow.cur_ma !== undefined) ? "last current_now " + phShow.cur_ma + " mA" : "rate —";
      $("chargeStatus").appendChild(el("span", "badge warn", "phone link reconnecting"));
    } else {
      $("chargeSub").textContent = (phShow.percent_cc !== null && phShow.percent_cc !== undefined) ? phShow.percent_cc.toFixed(1) + "% of 5.000 Ah counter" : "charge counter / 5.0 Ah";
      if (phShow.charge_rate_ma !== null && phShow.charge_rate_ma !== undefined && phShow.charge_rate_ma > 0) {
        $("chargeRate").textContent = "charge rate ~" + phShow.charge_rate_ma.toFixed(0) + " mA" + (phShow.cur_ma !== null ? " · current_now " + phShow.cur_ma + " mA" : "") + (phShow.gauge_eta_s ? " · gauge ETA " + fmtDur(phShow.gauge_eta_s) : "");
      } else if (phShow.cur_ma !== null && phShow.cur_ma !== undefined) {
        $("chargeRate").textContent = "current_now " + phShow.cur_ma + " mA" + (phShow.gauge_eta_s ? " · gauge ETA " + fmtDur(phShow.gauge_eta_s) : "");
      } else {
        $("chargeRate").textContent = "charge rate —";
      }
      const bcls = phShow.charging ? "ok" : ((phShow.status || "") === "Discharging" || phShow.wake === "Asleep" ? "" : "warn");
      const b = el("span", "badge " + bcls, (phShow.status || "unknown") + " · " + (phShow.wake || "?"));
      $("chargeStatus").appendChild(b);
    }
  } else {
    $("battPct").textContent = "—"; $("battFill").style.height = "0%";
    $("chargeAh").textContent = "offline"; $("chargeSub").textContent = ph.error || "adb unavailable";
    $("chargeRate").textContent = "—"; $("chargeStatus").textContent = "";
  }

  // timeline
  const tl = $("timeline"); tl.innerHTML = "";
  DATA.timeline.forEach((st, i) => {
    const d = el("div", "step " + st.state);
    d.appendChild(el("div", "n", "STEP 0" + (i+1)));
    d.appendChild(el("div", "lbl", st.label));
    d.appendChild(el("div", "st", st.state === "active" ? "IN PROGRESS" : st.state.toUpperCase()));
    if (st.progress !== null && st.progress !== undefined) {
      const m = el("div", "mini"); const f = el("i"); f.style.width = Math.min(100, st.progress) + "%"; m.appendChild(f); d.appendChild(m);
    }
    tl.appendChild(d);
  });

  // active run metrics
  const ar = DATA.active_run;
  const sm = ar ? ar.summary : null;
  const rs = $("runStats"); rs.innerHTML = "";
  const activeLabel = ar ? ar.label : (p.code === "run_a" ? "A" : (p.code === "run_b" ? "B" : null));
  const runObj = activeLabel ? DATA.runs[activeLabel] : null;
  const s = (sm || (runObj ? runObj.summary : null));
  function kv(k, v, sub, cls){
    const d = el("div", "kv" + (cls ? " " + cls : ""));
    d.appendChild(el("div", "k", k)); d.appendChild(el("div", "v", v));
    if (sub) d.appendChild(el("div", "s", sub));
    rs.appendChild(d);
  }
  if (s) {
    kv("Mean draw", s.mean_ma.toFixed(1) + " mA", "current_now mean · median " + s.median_ma.toFixed(1) + " mA", activeLabel === "B" ? "good" : "warn");
    kv("Counter rate", s.cc_rate_ma.toFixed(1) + " mA", s.drop_mah.toFixed(1) + " mAh dropped over " + fmtMin(s.duration_min));
    kv("Duration", fmtDur(s.duration_s), s.rows + " rows · capacity " + s.cap_start + "% → " + s.cap_end + "%");
    kv("Brightness", s.brightness.join(", "), "applied setting · policies " + JSON.stringify(s.policies));
    kv("Projected runtime", s.projected_h_current ? (s.projected_h_current.toFixed(1) + " h") : "—", "from current_now @ 5 Ah");
    kv("Counter projection", s.projected_h_counter ? (s.projected_h_counter.toFixed(1) + " h") : "—", "from charge counter slope");
    kv("Active rows", s.active_rows + " / " + s.rows, "charging rows " + s.charging_rows + " · interactive " + s.interactive_rows);
    kv("Voltage / temp", s.voltage_start_mv + " → " + s.voltage_end_mv + " mV", s.temp_start_c + " → " + s.temp_end_c + " °C");
  } else {
    kv("Mean draw", "—", "no CSV rows yet");
    kv("Counter rate", "—", "waiting");
    kv("Duration", "—", "target 10h = 600 min");
    kv("Brightness", "—", "logger not started");
  }
  $("runNote").textContent = ar ? ("Run " + ar.label + " progress: " + fmtMin(ar.elapsed_s/60) + " of 600 min · " + fmtDur(ar.remaining_s) + " remaining · " + ar.progress.toFixed(1) + "%") : (p.code === "complete" ? "Both runs finished. See measured results below." : "Waiting for the active run CSV. The chart will populate when a run is armed.");
  if (ar) $("runNote").textContent += " · All reads are read-only; the phone stays untouched.";

  // phone rows
  const pr = $("phoneRows"); pr.innerHTML = "";
  function row(k, v){
    const d = el("div", "prow"); d.appendChild(el("span", null, k));
    const val = el("span"); if (v instanceof Node) val.appendChild(v); else val.textContent = v;
    d.appendChild(val); pr.appendChild(d);
  }
  function badge(text, cls){ return el("span", "badge " + (cls||""), text); }
  if (ph.online) {
    row("adb connection", badge("ONLINE", "ok"));
    row("Battery level", ph.cap + "% · " + fmtMaybe(ph.status));
    row("Charge counter", (ph.cc ?? "—") + " µAh");
    row("current_now / avg", fmtMaybe(ph.cur_ma) + " mA / " + fmtMaybe(ph.avg_ma) + " mA");
    row("Temperature", fmtMaybe(ph.temp_c, " °C"));
    row("Wakefulness / idle", (ph.wake || "—") + " · " + (ph.idle || "—") + (ph.force_idle === "true" ? " (forced)" : ""));
    row("Charger disable node", ph.chg_node === "1" ? badge("1 · charging blocked", "bad") : (ph.chg_node === "0" ? badge("0 · charging allowed", "ok") : (ph.chg_node || "—")));
    row("Keyguard / lock timeout", (ph.keyguard || "—") + " · " + (ph.lock_timeout || "—"));
    row("Phone drain_arm", ph.arm ? badge(ph.arm, "ok") : "not armed");
    row("Phone CSV rows A / B", (ph.rows ? ph.rows.A : "—") + " / " + (ph.rows ? ph.rows.B : "—"));
    row("Orchestrator service", badge((svc.state || "?") + (svc.pid ? " · pid " + svc.pid : ""), svc.state === "active" ? "ok" : "warn"));
    row("Service restarts", String(svc.restarts ?? "—"));
  } else if (DATA.last_good_phone) {
    const lp = DATA.last_good_phone;
    const lastTime = lp.t ? new Date(lp.t * 1000).toLocaleTimeString() : "—";
    row("adb connection", badge("RECONNECTING", "warn"));
    row("Detail", ph.error || "phone link dropped; retrying every 5s");
    row("Last phone reading", lastTime + " · " + lp.cap + "% · " + fmtMaybe(lp.cc_ah) + " Ah · node " + (lp.chg_node || "—"));
    row("Last current_now", fmtMaybe(lp.cur_ma) + " mA · " + (lp.status || "—"));
    row("Last CSV rows A / B", (lp.rows ? lp.rows.A : "—") + " / " + (lp.rows ? lp.rows.B : "—"));
    row("Note", "Phone-side logger and charger guard keep running if adb drops");
    row("Orchestrator service", badge((svc.state || "?") + (svc.pid ? " · pid " + svc.pid : ""), svc.state === "active" ? "ok" : "warn"));
    row("Service restarts", String(svc.restarts ?? "—"));
  } else {
    row("adb connection", badge("OFFLINE", "bad"));
    row("Detail", ph.error || "phone not connected");
    row("Orchestrator service", badge((svc.state || "?") + (svc.pid ? " · pid " + svc.pid : ""), svc.state === "active" ? "ok" : "warn"));
  }

  // download links
  $("dlA").classList.toggle("disabled", !(DATA.runs.A && (DATA.runs.A.rows > 0)));
  $("dlB").classList.toggle("disabled", !(DATA.runs.B && (DATA.runs.B.rows > 0)));
  $("svcFoot").textContent = "service " + (svc.state || "?") + (svc.pid ? " · pid " + svc.pid : "") + " · phone poll ~30s (5s retry when reconnecting)";

  // results
  const rw = $("resultsWrap");
  rw.innerHTML = "";
  const A = DATA.runs.A.summary, B = DATA.runs.B.summary;
  if (!A && !B) {
    rw.appendChild(el("div", "mini-note", "No completed run yet. Results appear as soon as CSV rows exist."));
  } else {
    const tbl = el("table", "results");
    const head = el("tr"); ["Metric", "Run A · OFF", "Run B · ON"].forEach(h => head.appendChild(el("th", null, h))); tbl.appendChild(head);
    function tr(name, a, b){
      const row = el("tr"); row.appendChild(el("td", null, name));
      row.appendChild(el("td", null, a)); row.appendChild(el("td", null, b)); tbl.appendChild(row);
    }
    tr("Mean draw (current_now)", A ? A.mean_ma.toFixed(1) + " mA" : "—", B ? B.mean_ma.toFixed(1) + " mA" : "—");
    tr("Counter rate", A ? A.cc_rate_ma.toFixed(1) + " mA" : "—", B ? B.cc_rate_ma.toFixed(1) + " mA" : "—");
    tr("Duration", A ? fmtMin(A.duration_min) : "—", B ? fmtMin(B.duration_min) : "—");
    tr("Capacity start → end", A ? A.cap_start + "% → " + A.cap_end + "%" : "—", B ? B.cap_start + "% → " + B.cap_end + "%" : "—");
    tr("Brightness", A ? A.brightness.join(", ") : "—", B ? B.brightness.join(", ") : "—");
    tr("Active CSV rows", A ? A.active_rows + " / " + A.rows : "—", B ? B.active_rows + " / " + B.rows : "—");
    tr("Charging rows", A ? String(A.charging_rows) : "—", B ? String(B.charging_rows) : "—");
    rw.appendChild(tbl);
    if (DATA.comparison) {
      const c = DATA.comparison;
      const b = el("div", "result-banner");
      b.innerHTML = "<b>" + (c.provisional ? "Provisional comparison" : "Measured comparison") + ":</b> mean current magnitude A=" + A.mean_ma.toFixed(1) + " mA vs B=" + B.mean_ma.toFixed(1) + " mA — difference <b>" + c.diff_ma.toFixed(1) + " mA" + (c.pct !== null ? " (" + c.pct.toFixed(1) + "%)" : "") + "</b>; charge-counter rate A=" + A.cc_rate_ma.toFixed(1) + " mA vs B=" + B.cc_rate_ma.toFixed(1) + " mA — difference <b>" + c.cc_diff_ma.toFixed(1) + " mA" + (c.cc_pct !== null ? " (" + c.cc_pct.toFixed(1) + "%)" : "") + "</b>." + (c.provisional ? " Run B is still logging." : " Both runs finished.");
      rw.appendChild(b);
    } else if (A && !B) {
      rw.appendChild(el("div", "mini-note", "Run A logged; Run B is pending."));
    } else if (B && !A) {
      rw.appendChild(el("div", "mini-note", "Run B logged; Run A is pending."));
    }
  }

  // chart tabs
  document.querySelectorAll("#chartTabs button").forEach(btn => {
    const k = btn.dataset.chart;
    if (k === "A") btn.disabled = !(DATA.charts.A && DATA.charts.A.length);
    else if (k === "B") btn.disabled = !(DATA.charts.B && DATA.charts.B.length);
    else if (k === "charge") btn.disabled = !(DATA.charts.charge && DATA.charts.charge.length > 1);
    btn.classList.toggle("active", selectedChart === k);
  });

  // log
  $("logBox").textContent = (DATA.log || []).slice(-45).join("\n");
  $("updatedText").textContent = "updated " + fmtDur((Date.now() - lastFetch)/1000) + " ago";
  drawChart();
}

function pickChart(){
  if (selectedChart === "A" && DATA.charts.A.length) return "A";
  if (selectedChart === "B" && DATA.charts.B.length) return "B";
  if (selectedChart === "charge" && DATA.charts.charge.length > 1) return "charge";
  const p = DATA.phase.code;
  if (p === "run_a" && DATA.charts.A.length) return "A";
  if (p === "run_b" && DATA.charts.B.length) return "B";
  if (DATA.charts.charge && DATA.charts.charge.length > 1 && (p === "charging_a" || p === "charging_b" || p === "arming_a" || p === "arming_b")) return "charge";
  if (DATA.charts.A.length) return "A";
  if (DATA.charts.B.length) return "B";
  if (DATA.charts.charge.length > 1) return "charge";
  return null;
}

function drawChart(){
  const canvas = $("chart");
  const box = canvas.parentElement;
  const dpr = window.devicePixelRatio || 1;
  const W = box.clientWidth, H = box.clientHeight;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0,0,W,H);
  const tip = $("tooltip"); tip.style.display = "none";
  const legend = $("chartLegend"); legend.innerHTML = "";
  chartGeom = null;
  if (!DATA) return;
  const kind = pickChart();
  if (!kind) {
    ctx.fillStyle = "#8e9c83"; ctx.font = "13px Inter, system-ui, sans-serif"; ctx.textAlign = "center";
    ctx.fillText("No chart data yet — waiting for CSV or charging samples", W/2, H/2);
    return;
  }
  const pad = {l: 54, r: 18, t: 18, b: 34};
  const plotW = Math.max(10, W - pad.l - pad.r), plotH = Math.max(10, H - pad.t - pad.b);
  let pts, xMax, title, unit, isCharge = false;
  if (kind === "charge") {
    isCharge = true;
    pts = DATA.charts.charge.map(p => ({x:p[0], y:p[1], level:p[2]}));
    xMax = Math.max(1, pts[pts.length-1].x);
    title = "Charge counter over time (mAh)"; unit = "mAh";
  } else {
    pts = DATA.charts[kind].map(p => ({x:p[0], y:p[1], cc:p[2], cap:p[3]}));
    xMax = 600;
    title = "Current draw — Run " + kind + " (mA)"; unit = "mA";
  }
  let yMin = Math.min(...pts.map(p => p.y));
  let yMax = Math.max(...pts.map(p => p.y));
  if (isCharge) { yMin = Math.max(0, yMin - 50); yMax = yMax + 50; }
  else { yMin = 0; yMax = Math.max(10, yMax * 1.15); }
  const Y = v => pad.t + plotH - ((v - yMin) / Math.max(1e-9, yMax - yMin)) * plotH;
  const X = v => pad.l + (v / xMax) * plotW;
  // grid
  ctx.strokeStyle = "rgba(142,156,131,.18)"; ctx.lineWidth = 1;
  ctx.fillStyle = "#8e9c83"; ctx.font = "10.5px Inter, system-ui, sans-serif";
  for (let i = 0; i <= 4; i++) {
    const yv = yMin + (yMax - yMin) * i / 4;
    const yy = Y(yv);
    ctx.beginPath(); ctx.moveTo(pad.l, yy); ctx.lineTo(W - pad.r, yy); ctx.stroke();
    ctx.textAlign = "right"; ctx.textBaseline = "middle";
    ctx.fillText(isCharge ? Math.round(yv) + "" : Math.round(yv) + " mA", pad.l - 8, yy);
  }
  for (let i = 0; i <= 6; i++) {
    const xv = xMax * i / 6;
    const xx = X(xv);
    ctx.beginPath(); ctx.moveTo(xx, pad.t); ctx.lineTo(xx, pad.t + plotH); ctx.stroke();
    ctx.textAlign = "center"; ctx.textBaseline = "top";
    ctx.fillText(Math.round(xv) + "m", xx, pad.t + plotH + 8);
  }
  // mean line for run
  if (!isCharge) {
    const mean = DATA.charts.meta[kind].mean_ma;
    if (mean) {
      const yy = Y(mean);
      ctx.save(); ctx.setLineDash([5,5]); ctx.strokeStyle = "rgba(255,138,61,.7)"; ctx.beginPath(); ctx.moveTo(pad.l, yy); ctx.lineTo(W-pad.r, yy); ctx.stroke(); ctx.restore();
      const lg = el("span"); lg.innerHTML = "mean <b>" + mean.toFixed(1) + " mA</b> (dashed)"; legend.appendChild(lg);
    }
  }
  // line + fill
  if (pts.length > 0) {
    const color = isCharge ? "#c8ff3d" : (kind === "B" ? "#c8ff3d" : "#ff8a3d");
    ctx.beginPath();
    pts.forEach((p, i) => { const xx = X(p.x), yy = Y(p.y); if (i === 0) ctx.moveTo(xx, yy); else ctx.lineTo(xx, yy); });
    ctx.lineJoin = "round"; ctx.lineWidth = 2.2; ctx.strokeStyle = color; ctx.stroke();
    const grad = ctx.createLinearGradient(0, pad.t, 0, pad.t + plotH);
    grad.addColorStop(0, isCharge ? "rgba(200,255,61,.22)" : (kind === "B" ? "rgba(200,255,61,.18)" : "rgba(255,138,61,.18)"));
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.lineTo(X(pts[pts.length-1].x), pad.t + plotH);
    ctx.lineTo(X(pts[0].x), pad.t + plotH);
    ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
    const lg = el("span"); lg.innerHTML = "<b>" + title + "</b> · " + pts.length + " points"; legend.appendChild(lg);
  }
  chartGeom = {kind, isCharge, pts, X, Y, W, H, pad, xMax, yMin, yMax, unit};
}

// tooltip interaction
const canvasEl = $("chart");
canvasEl.addEventListener("mousemove", (ev) => {
  if (!chartGeom || !DATA) return;
  const rect = canvasEl.getBoundingClientRect();
  const mx = ev.clientX - rect.left;
  const g = chartGeom;
  const tip = $("tooltip");
  if (!g.pts || !g.pts.length || mx < g.pad.l || mx > g.W - g.pad.r) { tip.style.display = "none"; return; }
  const xv = (mx - g.pad.l) / (g.W - g.pad.l - g.pad.r) * g.xMax;
  let best = g.pts[0], bd = Math.abs(best.x - xv);
  for (const p of g.pts) { const d = Math.abs(p.x - xv); if (d < bd) { bd = d; best = p; } }
  tip.style.display = "block";
  let html = "<b>" + best.x.toFixed(1) + " min</b>";
  if (g.isCharge) html += "<br>charge counter <b>" + best.y.toFixed(0) + " mAh</b><br>battery " + best.level + "%";
  else html += "<br>current draw <b>" + best.y.toFixed(1) + " mA</b><br>charge counter " + best.cc.toFixed(0) + " mAh<br>capacity " + best.cap + "%";
  tip.innerHTML = html;
  let tx = ev.clientX - rect.left + 14, ty = ev.clientY - rect.top - 10;
  if (tx + 190 > g.W) tx = ev.clientX - rect.left - 190;
  tip.style.left = tx + "px"; tip.style.top = ty + "px";
});
canvasEl.addEventListener("mouseleave", () => { $("tooltip").style.display = "none"; });

function updateUpdatedText(){
  if (!lastFetch) return;
  $("updatedText").textContent = "updated " + fmtDur((Date.now() - lastFetch)/1000) + " ago";
  // live countdowns each second
  if (DATA && DATA.phase && DATA.phase.eta_seconds !== null && DATA.phase.eta_seconds !== undefined) {
    const elapsed = Math.max(0, (Date.now() - lastFetch)/1000);
    $("etaBig").textContent = fmtDur(Math.max(0, DATA.phase.eta_seconds - elapsed));
  }
  if (DATA && DATA.active_run) {
    const elapsed = Math.max(0, (Date.now() - lastFetch)/1000);
    $("runNote").textContent = "Run " + DATA.active_run.label + " progress: " + fmtMin(DATA.active_run.elapsed_s/60) + " of 600 min · " + fmtDur(Math.max(0, DATA.active_run.remaining_s - elapsed)) + " remaining · " + DATA.active_run.progress.toFixed(1) + "% · All reads are read-only; the phone stays untouched.";
  }
}

$("autoBtn").addEventListener("click", () => {
  AUTO = !AUTO;
  $("autoBtn").classList.toggle("on", AUTO);
  $("autoBtn").textContent = "Auto-refresh: " + (AUTO ? "ON" : "OFF");
  $("liveText").textContent = AUTO ? "LIVE" : "PAUSED";
  if (AUTO) fetchStatus();
});
$("refreshBtn").addEventListener("click", async () => {
  await fetch("/api/refresh", {method:"POST"}).catch(()=>{});
  setTimeout(() => fetchStatus(true), 1200);
});
$("copyBtn").addEventListener("click", async () => {
  if (!DATA) return;
  const p = DATA.phase, ph = DATA.phone;
  const lines = [
    "QuickRecharge Drain Lab status @ " + new Date().toLocaleString(),
    "Phase: " + p.title + " — " + p.subtitle,
    "Detail: " + (p.detail || ""),
    ph.online ? ("Battery: " + ph.cap + "% · " + (ph.cc_ah ?? "—") + " Ah / 5.0 Ah · status " + ph.status + " · " + (ph.wake || "?")) : "Phone: OFFLINE",
    "Service: " + (DATA.service.state || "?") + " · pid " + (DATA.service.pid || "—"),
  ];
  if (DATA.active_run && DATA.active_run.summary) {
    const s = DATA.active_run.summary;
    lines.push("Run " + DATA.active_run.label + ": " + s.mean_ma.toFixed(1) + " mA mean draw · counter " + s.cc_rate_ma.toFixed(1) + " mA · " + s.rows + " rows · " + fmtMin(s.duration_min));
  }
  try { await navigator.clipboard.writeText(lines.join("\n")); $("copyBtn").textContent = "Copied"; setTimeout(()=>$("copyBtn").textContent="Copy summary", 1400); }
  catch(e) { alert(lines.join("\n")); }
});
document.querySelectorAll("#chartTabs button").forEach(btn => {
  btn.addEventListener("click", () => { selectedChart = btn.dataset.chart; render(); });
});
window.addEventListener("resize", () => { if (DATA) drawChart(); });

setInterval(() => { updateUpdatedText(); }, 1000);
setInterval(() => { if (AUTO) fetchStatus(); }, 3000);
fetchStatus();
</script>
</body>
</html>
"""


class Handler(BaseHTTPRequestHandler):
    server_version = "QuickRechargeDrainMonitor/1.0"

    def log_message(self, fmt, *args):  # keep journal quiet
        if args and str(args[0]).startswith("GET /api/status"):
            return
        super().log_message(fmt, *args)

    def _send(self, code, body, ctype="application/json"):
        data = body.encode("utf-8") if isinstance(body, str) else body
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store, max-age=0")
        self.end_headers()
        try:
            self.wfile.write(data)
        except BrokenPipeError:
            pass

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path in ("/", "/index.html"):
            self._send(200, HTML_PAGE, "text/html; charset=utf-8")
        elif path == "/api/status":
            try:
                payload = build_payload()
                self._send(200, json.dumps(payload, default=str))
            except Exception as exc:  # noqa: BLE001
                self._send(500, json.dumps({"error": str(exc)}))
        elif path.startswith("/api/csv/"):
            label = path.rsplit("/", 1)[-1].upper()
            if label not in ("A", "B"):
                self._send(404, "not found", "text/plain")
                return
            host = f"{run_base_dir(label)}/drain_{label}_sys.csv"
            text = ""
            if os.path.exists(host):
                text = read_tail(host, max_bytes=6_000_000)
            else:
                r = run_cmd([ADB, "-s", SERIAL, "exec-out", "cat", f"{PHONE_DIR}/drain_{label}_sys.csv"], timeout=35)
                if r.returncode == 0 and "unix_time," in (r.stdout or "")[:200]:
                    text = r.stdout or ""
            if "unix_time," not in text[:200]:
                self._send(404, "no CSV yet", "text/plain")
            else:
                self._send(200, text, "text/csv; charset=utf-8")
        elif path == "/api/refresh":
            self._send(405, "use POST", "text/plain")
        else:
            self._send(404, "not found", "text/plain")

    def do_POST(self):
        path = self.path.split("?", 1)[0]
        if path == "/api/refresh":
            WAKE.set()
            self._send(200, json.dumps({"ok": True}))
        else:
            self._send(404, "not found", "text/plain")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--port", type=int, default=8787)
    args = parser.parse_args()
    load_history()
    threading.Thread(target=worker_loop, daemon=True).start()
    httpd = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"QuickRecharge drain dashboard on http://{args.host}:{args.port}", flush=True)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
