#!/usr/bin/env python3
"""Live dashboard for the unattended QuickRecharge 10-hour A/B drain run.

Serves a dark single-page monitor on http://localhost:8877 (and the LAN
address) and polls the phone over adb plus the orchestrator log. Read-only:
it never changes the phone, the run, or any file.

Run:  python3 tools/drain-dashboard.py [--port 8877] [--host 0.0.0.0]
"""

from __future__ import annotations

import argparse
import csv
import html
import io
import json
import os
import re
import subprocess
import threading
import time
from datetime import datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from zoneinfo import ZoneInfo

ADB = os.environ.get(
    "ADB",
    "/home/kevin/.cache/platform-tools-dl/platform-tools/adb",
)
if not os.path.exists(ADB):
    ADB = "adb"
SERIAL = os.environ.get("PHONE_SERIAL", "152934558S004858")
LOG = "/tmp/opencode/drain_ab.log"
LOCAL_DIR = "/home/kevin/battery-optimisation/measurements/2026-12-25"
PHONE_DIR = "/sdcard/Android/data/com.optimizer/files"
WAT = ZoneInfo("Africa/Lagos")
CACHE_SECONDS = 5

_lock = threading.Lock()
_cache = {"at": 0.0, "payload": None}

PHONE_SCRIPT = r"""
echo "EPOCH=$(date +%s)"
echo "CAP=$(cat /sys/class/power_supply/battery/capacity 2>/dev/null)"
echo "CC=$(cat /sys/class/power_supply/battery/charge_counter 2>/dev/null)"
echo "CUR=$(cat /sys/class/power_supply/battery/current_now 2>/dev/null)"
echo "VOLT=$(cat /sys/class/power_supply/battery/voltage_now 2>/dev/null)"
echo "CHG=$(cat /sys/devices/platform/charger-manager/tran_aichg_disable_charger 2>/dev/null)"
GP=$(cat /data/local/tmp/drain_guard.pid 2>/dev/null)
echo "GUARD=$GP"
if [ -n "$GP" ] && [ -d "/proc/$GP" ]; then echo "GUARDRUN=1"; else echo "GUARDRUN=0"; fi
echo "ARM=$(cat /sdcard/Android/data/com.optimizer/files/drain_arm 2>/dev/null)"
echo "MOCK=$(dumpsys battery | sed -n 's/.*level: \([0-9]*\).*/\1/p' | head -1)"
echo "USB=$(dumpsys battery | sed -n 's/.*USB powered: \(.*\)/\1/p' | head -1)"
echo "STATUS=$(dumpsys battery | sed -n 's/.*status: \([0-9]*\).*/\1/p' | head -1)"
echo "SCREEN=$(dumpsys deviceidle | sed -n 's/.*mScreenOn=\([a-z]*\).*/\1/p' | head -1)"
for L in A B; do
  F=/sdcard/Android/data/com.optimizer/files/drain_${L}_sys.csv
  if [ -f "$F" ]; then
    echo "ROWS_$L=$(wc -l < "$F" | tr -d ' ')"
    echo "DONE_$L=$(cat /sdcard/Android/data/com.optimizer/files/drain_${L}_done 2>/dev/null)"
  else
    echo "ROWS_$L=0"
    echo "DONE_$L="
  fi
done
"""


def run(cmd, timeout=15):
    try:
        p = subprocess.run(cmd, capture_output=True, timeout=timeout)
        return p.returncode, p.stdout, p.stderr
    except Exception as exc:  # noqa: BLE001
        return 1, b"", str(exc).encode()


def read_phone():
    out = {}
    code, stdout, stderr = run([ADB, "-s", SERIAL, "shell", PHONE_SCRIPT])
    if code != 0:
        return {"connected": False, "error": stderr.decode(errors="replace").strip()[:300]}
    for line in stdout.decode(errors="replace").splitlines():
        if "=" in line:
            k, v = line.split("=", 1)
            out[k.strip()] = v.strip()
    out["connected"] = True
    return out


def fetch_csv(label):
    code, stdout, _ = run(
        [ADB, "-s", SERIAL, "exec-out", "cat", f"{PHONE_DIR}/drain_{label}_sys.csv"],
        timeout=25,
    )
    if code == 0 and stdout.count(b"\n") > 2 and b"unix_time" in stdout[:200]:
        return stdout.decode(errors="replace")
    for suffix in ("sys", "partial_sys"):
        path = os.path.join(LOCAL_DIR, f"drain_{label}_{suffix}.csv")
        if os.path.exists(path):
            return open(path, encoding="utf-8", errors="replace").read()
    return ""


def summarize_csv(text):
    if not text:
        return None
    rows = []
    reader = csv.DictReader(io.StringIO(text))
    for r in reader:
        try:
            rows.append(
                {
                    "t": int(r["unix_time"]),
                    "cap": int(r["cap"]),
                    "cc": int(r["charge_counter"]),
                    "cur": int(r["current_now"]),
                    "volt": int(r["voltage"]),
                    "temp": int(r["temp"]),
                    "status": r["status"],
                    "brightness": int(r["brightness"]),
                    "policy": r["policy"],
                    "active": r["active"] == "true",
                    "charging": r["charging"] == "true",
                    "recent": int(r["recent_count"]),
                }
            )
        except Exception:  # noqa: BLE001
            continue
    if not rows:
        return None
    first, last = rows[0], rows[-1]
    duration_s = max(1, last["t"] - first["t"])
    currents = [abs(x["cur"]) / 1000.0 for x in rows]
    mean_ma = sum(currents) / len(currents)
    delta_cc_mah = (first["cc"] - last["cc"]) / 1000.0
    cc_rate = delta_cc_mah / (duration_s / 3600.0) if duration_s else 0
    brightness = sorted({x["brightness"] for x in rows})
    policies = sorted({x["policy"] for x in rows})
    return {
        "rows": len(rows),
        "start_ts": first["t"],
        "end_ts": last["t"],
        "duration_s": duration_s,
        "duration_min": round(duration_s / 60.0, 1),
        "start_cap": first["cap"],
        "last_cap": last["cap"],
        "mean_ma": round(mean_ma, 1),
        "last_ma": round(currents[-1], 1),
        "min_ma": round(min(currents), 1),
        "max_ma": round(max(currents), 1),
        "cc_first_mah": round(first["cc"] / 1000.0, 1),
        "cc_last_mah": round(last["cc"] / 1000.0, 1),
        "cc_delta_mah": round(delta_cc_mah, 1),
        "cc_rate_ma": round(cc_rate, 1),
        "brightness": brightness,
        "policies": policies,
        "active_rows": sum(1 for x in rows if x["active"]),
        "charging_rows": sum(1 for x in rows if x["charging"]),
        "last_row_age_s": None,
        "stale": False,
        "start_iso": iso(first["t"]),
        "end_iso": iso(last["t"]),
    }


def iso(ts):
    if not ts:
        return ""
    return datetime.fromtimestamp(ts, WAT).strftime("%Y-%m-%d %H:%M:%S WAT")


def parse_log():
    events = []
    raw = []
    if os.path.exists(LOG):
        try:
            for line in open(LOG, encoding="utf-8", errors="replace").read().splitlines()[-400:]:
                raw.append(line)
                m = re.match(r"^(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}) (.*)$", line)
                if m:
                    events.append({"time": m.group(1), "msg": m.group(2)})
        except Exception:  # noqa: BLE001
            pass
    return events, raw[-14:]


def orchestrator_alive():
    code, stdout, _ = run(["pgrep", "-f", "bash /tmp/opencode/drain_ab.sh"], timeout=5)
    pids = [p.strip() for p in stdout.decode().split() if p.strip()]
    return pids


def build_payload():
    phone = read_phone()
    events, log_tail = parse_log()
    pids = orchestrator_alive()

    label = ""
    duration = 36000
    arm = phone.get("ARM", "")
    if arm:
        parts = arm.split()
        label = parts[0].upper() if parts else ""
        if len(parts) > 1:
            try:
                duration = int(parts[1])
            except ValueError:
                duration = 36000
    epoch = int(phone.get("EPOCH") or time.time())
    done_a = phone.get("DONE_A", "")
    done_b = phone.get("DONE_B", "")
    done_current = phone.get(f"DONE_{label}", "") if label else ""

    runs = {}
    for lab in ("A", "B"):
        summary = summarize_csv(fetch_csv(lab)) if phone.get("connected") or os.path.exists(LOCAL_DIR) else None
        if summary:
            summary["last_row_age_s"] = max(0, epoch - summary["end_ts"])
            summary["stale"] = summary["last_row_age_s"] > 45
            summary["done"] = (done_a if lab == "A" else done_b).strip()
            # Progress is filled below for the active run
            summary["progress"] = None
            summary["eta_epoch"] = None
        runs[lab] = summary

    # Values from the phone live readings
    cap = int(phone.get("CAP") or 0)
    cc = int(phone.get("CC") or 0)
    cur = float(phone.get("CUR") or 0)
    chg = phone.get("CHG", "")
    guard_run = phone.get("GUARDRUN") == "1"

    phase = "unknown"
    phase_detail = ""
    detail_class = ""
    now = time.time()

    if not phone.get("connected"):
        phase = "PHONE DISCONNECTED"
        phase_detail = phone.get("error", "adb not reachable")
        detail_class = "danger"
    elif not pids:
        phase = "STOPPED / NEEDS ATTENTION"
        phase_detail = events[-1]["msg"] if events else "orchestrator not running"
        detail_class = "danger"
    elif label and not done_current:
        if label == "A":
            phase = "RUN A — POWER MODE OFF"
        else:
            phase = "RUN B — POWER MODE ON"
        phase_detail = f"{label} armed, 10 h drain in progress"
        detail_class = "active"
    elif label and done_current:
        phase = f"RUN {label} FINISHED"
        phase_detail = done_current
        detail_class = "warn" if "disarmed" in done_current or "charging" in done_current else "ok"
    elif chg == "0":
        phase = "RECHARGING / WAITING FOR 100%"
        last_done = done_b or done_a
        if last_done:
            phase_detail = f"last run: {last_done}"
        else:
            phase_detail = "charging enabled, waiting to arm next run"
        detail_class = "charge"
    else:
        phase = "PREPARING"
        phase_detail = events[-1]["msg"] if events else ""
        detail_class = "warn"

    active = None
    if label and not done_current and runs.get(label):
        active = runs[label]
        elapsed = max(0, epoch - active["start_ts"])
        progress = max(0.0, min(1.0, elapsed / duration))
        active["progress"] = round(progress, 4)
        active["elapsed_s"] = elapsed
        active["remaining_s"] = max(0, duration - elapsed)
        active["eta_epoch"] = active["start_ts"] + duration
        active["eta_iso"] = iso(active["eta_epoch"])
        active["duration_total_s"] = duration

    # ETA for the whole run derived from existing milestones.
    next_steps = []
    if active:
        next_steps.append(f"Finish Run {label}: {active['eta_iso']}")
    if active and label == "A":
        next_steps.append("Recharge to 100%, then Run B (10 h Power Mode ON)")
    elif active and label == "B":
        next_steps.append("Pull CSVs, then analyze A vs B")
    elif phase.startswith("RECHARGING"):
        next_steps.append("Auto-start Run B when battery reaches 100%")

    payload = {
        "now": epoch,
        "now_iso": iso(epoch),
        "last_poll": datetime.now(WAT).strftime("%Y-%m-%d %H:%M:%S WAT"),
        "phone": {
            "connected": phone.get("connected", False),
            "error": phone.get("error", ""),
            "real_cap": cap,
            "charge_counter_mah": round(cc / 1000.0, 1),
            "current_ma": round(abs(cur) / 1000.0, 1),
            "current_sign_ma": round(cur / 1000.0, 1),
            "charger_disabled": chg == "1",
            "chg_flag": chg,
            "mock_level": phone.get("MOCK", ""),
            "usb_powered": phone.get("USB", ""),
            "status": phone.get("STATUS", ""),
            "screen_on": phone.get("SCREEN", ""),
            "guard_running": guard_run,
            "guard_pid": phone.get("GUARD", ""),
        },
        "orchestrator": {
            "alive": bool(pids),
            "pids": pids,
            "last_log": log_tail[-1] if log_tail else "",
        },
        "phase": phase,
        "phase_detail": phase_detail,
        "detail_class": detail_class,
        "active_label": label if active else "",
        "active_run": active,
        "runs": runs,
        "arm": arm,
        "done": {"A": done_a.strip(), "B": done_b.strip()},
        "events": events[-12:],
        "log_tail": log_tail,
        "next_steps": next_steps,
    }
    return payload


def cached_payload():
    now = time.time()
    with _lock:
        if _cache["payload"] is not None and now - _cache["at"] < CACHE_SECONDS:
            return _cache["payload"]
    payload = build_payload()
    with _lock:
        _cache["at"] = time.time()
        _cache["payload"] = payload
    return payload


PAGE = r"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>QuickRecharge — Drain Monitor</title>
<style>
  :root {
    --bg:#070907; --surface:#10130F; --surface2:#171B15; --line:#272D24;
    --text:#F1F5E9; --muted:#858D7C; --lime:#C9FF3D; --orange:#FF6B2C;
    --red:#FF4D4D; --blue:#6CC7FF;
  }
  * { box-sizing:border-box; }
  body { margin:0; background:var(--bg); color:var(--text);
    font-family:ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size:14px; line-height:1.45; }
  .wrap { max-width:1100px; margin:0 auto; padding:22px 18px 50px; }
  header { display:flex; flex-wrap:wrap; gap:12px; align-items:center;
    justify-content:space-between; margin-bottom:18px; }
  h1 { font-size:18px; letter-spacing:.06em; margin:0; font-weight:800; }
  h1 span { color:var(--lime); }
  .sub { color:var(--muted); font-size:12px; }
  .pill { border:1px solid var(--line); border-radius:999px; padding:4px 10px;
    font-size:11px; color:var(--muted); white-space:nowrap; }
  .phase { border:1px solid var(--line); border-radius:16px; padding:16px 18px;
    margin-bottom:16px; background:var(--surface); display:flex; flex-wrap:wrap;
    gap:12px; align-items:center; justify-content:space-between; }
  .phase.active { border-color:var(--lime); box-shadow:0 0 0 1px rgba(201,255,61,.18); }
  .phase.charge { border-color:var(--blue); }
  .phase.warn { border-color:var(--orange); }
  .phase.ok { border-color:var(--lime); }
  .phase.danger { border-color:var(--red); }
  .phase .label { font-size:20px; font-weight:800; color:var(--lime); letter-spacing:.04em; }
  .phase.charge .label { color:var(--blue); }
  .phase.warn .label { color:var(--orange); }
  .phase.danger .label { color:var(--red); }
  .phase .detail { color:var(--muted); font-size:12px; margin-top:3px; }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(250px,1fr));
    gap:12px; margin-bottom:14px; }
  .card { background:var(--surface); border:1px solid var(--line);
    border-radius:14px; padding:14px 16px; }
  .card h2 { margin:0 0 10px; font-size:11px; letter-spacing:.12em;
    color:var(--muted); font-weight:700; text-transform:uppercase; }
  .big { font-size:30px; font-weight:800; letter-spacing:-.02em; line-height:1.1; }
  .big.lime { color:var(--lime); } .big.orange { color:var(--orange); }
  .big.blue { color:var(--blue); } .big.red { color:var(--red); }
  .unit { font-size:13px; color:var(--muted); font-weight:400; margin-left:3px; }
  .row { display:flex; justify-content:space-between; gap:12px; padding:4px 0;
    border-bottom:1px dashed rgba(39,45,36,.65); font-size:12px; }
  .row:last-child { border-bottom:none; }
  .row .k { color:var(--muted); } .row .v { text-align:right; }
  .bar { height:9px; background:var(--surface2); border:1px solid var(--line);
    border-radius:99px; overflow:hidden; margin:10px 0 6px; }
  .bar > i { display:block; height:100%; background:linear-gradient(90deg,var(--lime),var(--orange)); }
  .twocol { display:grid; grid-template-columns:1.1fr .9fr; gap:12px; }
  @media (max-width:800px) { .twocol { grid-template-columns:1fr; } }
  .kv { display:flex; flex-wrap:wrap; gap:8px; }
  .chip { border:1px solid var(--line); background:var(--surface2); border-radius:999px;
    padding:3px 9px; font-size:11px; color:var(--muted); }
  .chip.on { color:var(--lime); border-color:rgba(201,255,61,.35); }
  .chip.off { color:var(--orange); border-color:rgba(255,107,44,.35); }
  .chip.bad { color:var(--red); border-color:rgba(255,77,77,.4); }
  .stale { color:var(--red); font-weight:700; }
  pre { margin:0; white-space:pre-wrap; word-break:break-word; font-size:11.5px;
    color:#c8d0bd; max-height:230px; overflow:auto; }
  .events { font-size:11.5px; }
  .events div { padding:4px 0; border-bottom:1px dashed rgba(39,45,36,.5); }
  .events .t { color:var(--muted); margin-right:8px; }
  .foot { color:var(--muted); font-size:11px; margin-top:16px; display:flex;
    justify-content:space-between; flex-wrap:wrap; gap:8px; }
  a { color:var(--lime); }
  .dot { width:8px; height:8px; display:inline-block; border-radius:50%;
    background:var(--lime); margin-right:6px; box-shadow:0 0 8px rgba(201,255,61,.7); }
  .dot.bad { background:var(--red); box-shadow:0 0 8px rgba(255,77,77,.7); }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <h1>QUICK<span>RECHARGE</span> // 10H A/B DRAIN MONITOR</h1>
      <div class="sub">Itel A673L · Android 15 · live phone telemetry + in-app drain logger</div>
    </div>
    <div class="pill" id="conn">connecting…</div>
  </header>

  <section class="phase" id="phaseBox">
    <div>
      <div class="label" id="phase">Loading…</div>
      <div class="detail" id="phaseDetail"></div>
    </div>
    <div class="pill" id="pollInfo">—</div>
  </section>

  <section class="card" id="runCard" style="margin-bottom:12px">
    <h2 id="runTitle">Current run</h2>
    <div class="grid" style="margin-bottom:0">
      <div>
        <div class="big lime" id="runElapsed">—</div>
        <div class="sub" id="runEta">—</div>
        <div class="bar"><i id="runBar" style="width:0%"></i></div>
        <div class="row"><span class="k">CSV rows</span><span class="v" id="runRows">—</span></div>
        <div class="row"><span class="k">Last row age</span><span class="v" id="runAge">—</span></div>
      </div>
      <div>
        <div class="big" id="runMean">—<span class="unit">mA mean</span></div>
        <div class="sub" id="runCap">—</div>
        <div class="row"><span class="k">Charge counter rate</span><span class="v" id="runCcRate">—</span></div>
        <div class="row"><span class="k">Current now (instant)</span><span class="v" id="runLast">—</span></div>
        <div class="row"><span class="k">Brightness / policy</span><span class="v" id="runBright">—</span></div>
      </div>
    </div>
  </section>

  <section class="grid">
    <div class="card">
      <h2>Phone battery (real gauge)</h2>
      <div class="big lime" id="battCap">—<span class="unit">%</span></div>
      <div class="row"><span class="k">Charge counter</span><span class="v" id="battCc">—</span></div>
      <div class="row"><span class="k">Current draw</span><span class="v" id="battCur">—</span></div>
      <div class="row"><span class="k">Mock level (UI/framework)</span><span class="v" id="battMock">—</span></div>
    </div>
    <div class="card">
      <h2>Charging &amp; safety nets</h2>
      <div class="kv" style="margin-bottom:8px" id="chips"></div>
      <div class="row"><span class="k">Charger disabled in hardware</span><span class="v" id="chgFlag">—</span></div>
      <div class="row"><span class="k">USB powered (framework)</span><span class="v" id="usbFlag">—</span></div>
      <div class="row"><span class="k">Battery status code</span><span class="v" id="statusCode">—</span></div>
      <div class="row"><span class="k">Phone-side guard</span><span class="v" id="guard">—</span></div>
      <div class="row"><span class="k">Screen</span><span class="v" id="screen">—</span></div>
    </div>
    <div class="card">
      <h2>Orchestrator</h2>
      <div class="row"><span class="k">Process</span><span class="v" id="orchAlive">—</span></div>
      <div class="row"><span class="k">Arm file</span><span class="v" id="armFile">—</span></div>
      <div class="row"><span class="k">Run A done</span><span class="v" id="doneA">—</span></div>
      <div class="row"><span class="k">Run B done</span><span class="v" id="doneB">—</span></div>
      <div class="sub" id="nextSteps" style="margin-top:8px"></div>
    </div>
  </section>

  <section class="twocol">
    <div class="card">
      <h2>Run comparison (as logged)</h2>
      <div class="grid" style="grid-template-columns:1fr 1fr; margin-bottom:0">
        <div>
          <div class="sub" style="margin-bottom:6px">RUN A · POWER MODE OFF</div>
          <div class="row"><span class="k">Duration</span><span class="v" id="aDur">—</span></div>
          <div class="row"><span class="k">Capacity</span><span class="v" id="aCap">—</span></div>
          <div class="row"><span class="k">Mean current</span><span class="v" id="aMean">—</span></div>
          <div class="row"><span class="k">Charge counter rate</span><span class="v" id="aCc">—</span></div>
          <div class="row"><span class="k">Brightness</span><span class="v" id="aBright">—</span></div>
          <div class="row"><span class="k">Done</span><span class="v" id="aDone">—</span></div>
        </div>
        <div>
          <div class="sub" style="margin-bottom:6px">RUN B · POWER MODE ON</div>
          <div class="row"><span class="k">Duration</span><span class="v" id="bDur">—</span></div>
          <div class="row"><span class="k">Capacity</span><span class="v" id="bCap">—</span></div>
          <div class="row"><span class="k">Mean current</span><span class="v" id="bMean">—</span></div>
          <div class="row"><span class="k">Charge counter rate</span><span class="v" id="bCc">—</span></div>
          <div class="row"><span class="k">Brightness</span><span class="v" id="bBright">—</span></div>
          <div class="row"><span class="k">Done</span><span class="v" id="bDone">—</span></div>
        </div>
      </div>
      <div class="sub" id="diffLine" style="margin-top:10px"></div>
    </div>
    <div class="card">
      <h2>Milestones</h2>
      <div class="events" id="events">—</div>
    </div>
  </section>

  <section class="card" style="margin-top:12px">
    <h2>Orchestrator log tail</h2>
    <pre id="logTail">—</pre>
  </section>

  <div class="foot">
    <span>Auto-refresh every 5 s · read-only · server time <span id="serverTime">—</span></span>
    <span>API: <a href="/api/status">/api/status</a></span>
  </div>
</div>
<script>
const $ = (id) => document.getElementById(id);
const fmt = (n, d=1) => (n === null || n === undefined || Number.isNaN(Number(n))) ? '—' : Number(n).toFixed(d);
const hms = (sec) => {
  if (sec === null || sec === undefined) return '—';
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec/3600), m = Math.floor((sec%3600)/60), s = sec%60;
  return `${h}h ${String(m).padStart(2,'0')}m ${String(s).padStart(2,'0')}s`;
};
const pct = (n) => `${Math.round((n || 0) * 100)}%`;
function text(id, v) { $(id).textContent = v; }

function render(p) {
  const ph = $('phaseBox');
  ph.className = 'phase ' + (p.detail_class || '');
  text('phase', p.phase);
  text('phaseDetail', p.phase_detail || '');
  const conn = $('conn');
  if (p.phone.connected) { conn.textContent = '● PHONE CONNECTED'; conn.style.color = 'var(--lime)'; }
  else { conn.textContent = '● PHONE DISCONNECTED'; conn.style.color = 'var(--red)'; }
  text('pollInfo', 'polled ' + p.last_poll);
  text('serverTime', p.last_poll);

  const a = p.active_run;
  const card = $('runCard');
  card.style.display = a ? '' : 'none';
  if (a) {
    text('runTitle', `Current run — Run ${p.active_label} · ${p.active_label === 'A' ? 'Power Mode OFF' : 'Power Mode ON'}`);
    const elapsed = (p.now - a.start_ts);
    text('runElapsed', hms(elapsed));
    text('runEta', `started ${a.start_iso} · ETA ${a.eta_iso} · ${pct(a.progress)} elapsed`);
    $('runBar').style.width = pct(a.progress);
    $('runBar').parentElement.style.background = a.stale ? 'rgba(255,77,77,.25)' : '';
    text('runRows', `${a.rows} rows · ${fmt(a.duration_min)} min logged`);
    text('runAge', a.stale ? `${a.last_row_age_s}s — STALE` : `${a.last_row_age_s}s ago`);
    $('runAge').className = a.stale ? 'v stale' : 'v';
    text('runMean', `${fmt(a.mean_ma)} mA mean${''}`);
    $('runMean').innerHTML = `${fmt(a.mean_ma)}<span class="unit">mA mean</span>`;
    text('runCap', `capacity ${a.start_cap}% → ${a.last_cap}%`);
    text('runCcRate', `${fmt(a.cc_rate_ma)} mA (counter ${a.cc_first_mah} → ${a.cc_last_mah} mAh)`);
    text('runLast', `${fmt(a.last_ma)} mA · min ${fmt(a.min_ma)} / max ${fmt(a.max_ma)}`);
    text('runBright', `${a.brightness.join(',')} / ${a.policies.join(',')} · active rows ${a.active_rows}`);
  } else {
    text('runTitle', 'Current run');
  }

  const phn = p.phone;
  $('battCap').innerHTML = `${phn.real_cap}<span class="unit">%</span>`;
  text('battCc', `${Number(phn.charge_counter_mah).toLocaleString()} mAh (${Math.round(phn.charge_counter_mah * 1000).toLocaleString()} µAh)`);
  text('battCur', `${fmt(phn.current_ma)} mA magnitude`);
  text('battMock', phn.mock_level === '' ? '—' : `${phn.mock_level}%`);
  text('chgFlag', phn.charger_disabled ? 'YES — draining' : 'no — charging enabled');
  $('chgFlag').style.color = phn.charger_disabled ? 'var(--orange)' : 'var(--lime)';
  text('usbFlag', phn.usb_powered || '—');
  text('statusCode', phn.status || '—');
  text('guard', phn.guard_running ? `running (PID ${phn.guard_pid})` : 'NOT RUNNING');
  $('guard').style.color = phn.guard_running ? 'var(--lime)' : 'var(--red)';
  text('screen', phn.screen_on || '—');

  const chips = $('chips'); chips.innerHTML = '';
  const chip = (label, on, cls='') => {
    const d = document.createElement('span');
    d.className = 'chip ' + (cls || (on ? 'on' : 'off'));
    d.textContent = label; chips.appendChild(d);
  };
  chip(phn.connected ? 'ADB online' : 'ADB offline', phn.connected, phn.connected ? 'on' : 'bad');
  chip(phn.charger_disabled ? 'Drain mode' : 'Charging enabled', phn.charger_disabled, phn.charger_disabled ? 'off' : 'on');
  chip(phn.guard_running ? 'Guard active' : 'Guard missing', phn.guard_running, phn.guard_running ? 'on' : 'bad');
  chip(p.orchestrator.alive ? 'Orchestrator alive' : 'Orchestrator stopped', p.orchestrator.alive, p.orchestrator.alive ? 'on' : 'bad');

  text('orchAlive', p.orchestrator.alive ? `running (PID ${p.orchestrator.pids.join(', ')})` : 'STOPPED');
  $('orchAlive').style.color = p.orchestrator.alive ? 'var(--lime)' : 'var(--red)';
  text('armFile', p.arm || 'none');
  text('doneA', p.done.A || '—');
  text('doneB', p.done.B || '—');
  text('nextSteps', p.next_steps.length ? 'Next: ' + p.next_steps.join(' → ') : '');

  for (const lab of ['A','B']) {
    const r = p.runs[lab], l = lab.toLowerCase();
    if (!r) {
      text(l+'Dur', '—'); text(l+'Cap', '—'); text(l+'Mean', '—');
      text(l+'Cc', '—'); text(l+'Bright', '—'); text(l+'Done', '—');
      continue;
    }
    text(l+'Dur', `${fmt(r.duration_min)} min (${r.rows} rows)`);
    text(l+'Cap', `${r.start_cap}% → ${r.last_cap}%`);
    text(l+'Mean', `${fmt(r.mean_ma)} mA`);
    text(l+'Cc', `${fmt(r.cc_rate_ma)} mA (${fmt(r.cc_delta_mah)} mAh)`);
    text(l+'Bright', r.brightness.join(', '));
    text(l+'Done', r.done || (lab === p.active_label ? 'in progress' : '—'));
  }
  const A = p.runs.A, B = p.runs.B, d = $('diffLine');
  if (A && B && A.duration_s && B.duration_s) {
    const n = Math.min(A.duration_s, B.duration_s);
    const dm = (1 - B.mean_ma / A.mean_ma) * 100;
    const dc = A.cc_rate_ma ? (1 - B.cc_rate_ma / A.cc_rate_ma) * 100 : 0;
    d.textContent = `Matched window ${fmt(n/60)} min: mean current A ${fmt(A.mean_ma)} → B ${fmt(B.mean_ma)} mA (${fmt(dm)}% lower); charge-counter rate A ${fmt(A.cc_rate_ma)} → B ${fmt(B.cc_rate_ma)} mA (${fmt(dc)}% lower). Note: A is full run only once complete; B still running.`;
  } else {
    d.textContent = 'Comparison appears here once Run B has logged rows (A on the left, B on the right).';
  }

  const ev = $('events'); ev.innerHTML = '';
  for (const e of p.events.slice().reverse()) {
    const div = document.createElement('div');
    const span = document.createElement('span'); span.className = 't'; span.textContent = e.time.slice(11);
    const msg = document.createElement('span'); msg.textContent = e.msg;
    div.appendChild(span); div.appendChild(msg); ev.appendChild(div);
  }
  if (!p.events.length) ev.textContent = 'No log lines yet.';
  $('logTail').textContent = p.log_tail.join('\n') || '—';
}

async function poll() {
  try {
    const r = await fetch('/api/status', { cache: 'no-store' });
    const p = await r.json();
    render(p);
  } catch (e) {
    text('phase', 'DASHBOARD SERVER UNREACHABLE');
    $('phaseBox').className = 'phase danger';
    text('phaseDetail', String(e));
  }
}
poll();
setInterval(poll, 5000);
</script>
</body>
</html>
"""


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):  # noqa: A003
        pass

    def do_GET(self):  # noqa: N802
        if self.path.split("?")[0] == "/api/status":
            payload = cached_payload()
            body = json.dumps(payload).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if self.path.split("?")[0] in ("/", "/index.html"):
            body = PAGE.encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        self.send_response(404)
        self.end_headers()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--host", default="0.0.0.0")
    ap.add_argument("--port", type=int, default=8877)
    args = ap.parse_args()
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"Dashboard on http://localhost:{args.port} (LAN {args.host}:{args.port})", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
