#!/bin/bash
# Realistic daily-use A/B control for the standaloneTest APK.
#
#   tools/daily_ab.sh start A1      # arm day A1: Power Mode OFF + daily logger
#   tools/daily_ab.sh start B1      # arm day B1: normal 30% auto-start + logger
#   tools/daily_ab.sh status [A1]
#   tools/daily_ab.sh stop A1       # stop, pull CSV/meta/stop, validate
#   tools/daily_ab.sh report        # summarize all pulled days in OUT
#   tools/daily_ab.sh normal        # leave watcher armed normally afterwards
#
# The logger is standaloneTest-only: no wake lock, no battery mock, no forced
# charging. It samples once a minute while the phone is awake and records real
# screen-on time, unlocks, battery, charge counter, current and Power Mode state.
# Use one fresh label per day/run: A1, A2 (baseline days), B1, B2 (Power Mode days).
#
# On this Itel/Android 15 build, broadcasts to a background app and Wi-Fi adb
# itself can be unreliable while the phone sleeps or another app is in front.
# start/stop/normal therefore briefly open QuickRecharge (it does not start a
# session), poll for the receiver's fresh result, then go Home. If the phone is
# asleep at stop, the script waits for it to be woken/unlocked.
#
# See measurements/2026-12-31/DAILY_USE_PROTOCOL.md for the full protocol.

set -u

ADB=${ADB:-/home/kevin/.cache/platform-tools-dl/platform-tools/adb}
OUT=${DAILY_OUT:-/home/kevin/battery-optimisation/measurements/2026-12-31/daily}
DIR=/sdcard/Android/data/com.optimizer/files
REPORT=/home/kevin/battery-optimisation/tools/daily_use_report.py
PKG=com.optimizer

die() { echo "ERROR: $*" >&2; exit 1; }

online() {
    timeout 10 "$ADB" -s "$SERIAL" get-state 2>/dev/null | grep -q '^device'
}

ensure_online() {
    local wait_s=${DAILY_ONLINE_WAIT:-600} i=0
    if online; then
        return 0
    fi
    while [ "$i" -lt "$wait_s" ]; do
        if [ $((i % 15)) -eq 0 ]; then
            "$ADB" connect "$SERIAL" >/dev/null 2>&1 || true
            if [ $((i % 60)) -eq 0 ]; then
                echo "waiting for $SERIAL (wake/unlock the phone; keep Wireless debugging on)..." >&2
            fi
        fi
        sleep 1
        i=$((i + 1))
        if online; then
            return 0
        fi
    done
    die "device $SERIAL did not come online within ${wait_s}s; wake/unlock it and retry"
}

need_device() {
    if [ -n "${ADB_SERIAL:-}" ]; then
        SERIAL=$ADB_SERIAL
        ensure_online
        return 0
    fi
    local list count
    list=$("$ADB" devices 2>/dev/null | awk 'NR>1 && $2=="device" {print $1}')
    count=$(printf '%s\n' "$list" | grep -c . || true)
    if [ "$count" -eq 0 ]; then
        die "no adb device online. Connect Wi-Fi adb and set ADB_SERIAL=<ip:port> (recommended for overnight runs)."
    fi
    if [ "$count" -gt 1 ]; then
        die "multiple adb devices online; set ADB_SERIAL=<serial>. Devices: $(echo $list)"
    fi
    SERIAL=$list
}

out() { timeout 60 "$ADB" -s "$SERIAL" shell "$@" 2>/dev/null | tr -d '\r'; }
sh_() { timeout 60 "$ADB" -s "$SERIAL" shell "$@" >/dev/null 2>&1; }

check_label() {
    [[ "$1" =~ ^[A-Z0-9_]{1,8}$ ]] || die "label must be 1-8 chars A-Z, 0-9 or _ (for example A1, A2, B1, B2)"
}

arm_mode() {
    case "$1" in
        A*) echo off ;;
        B*) echo auto ;;
        *) die "label must start with A (Power Mode off) or B (auto-start at 30%)" ;;
    esac
}

battery_dump() { out dumpsys battery; }
battery_level() {
    local l
    l=$(out dumpsys battery | awk '/level:/{print $2; exit}')
    [ -n "$l" ] || l=$(out cat /sys/class/power_supply/battery/capacity 2>/dev/null)
    echo "${l:-}"
}
battery_powered() { out dumpsys battery | awk '/AC powered:|USB powered:|Wireless powered:|Dock powered:/{print $1, $2, $3}'; }
watcher_running() {
    out dumpsys activity services "$PKG" | grep -q "PowerService" && echo yes || echo no
}
logger_running() {
    out dumpsys activity services "$PKG" | grep -q "DailyLoggerService" && echo yes || echo no
}
latest_row() {
    out "tail -n 2 $DIR/daily_$1_sys.csv 2>/dev/null | tail -n 1" 2>/dev/null
}

foreground_app() {
    out am start -n "$PKG/.MainActivity" >/dev/null 2>&1 || true
    sleep 3
}

background_app() {
    out input keyevent 3 >/dev/null 2>&1 || true
    sleep 1
}

# Deliver a test-only control broadcast with the app in front and wait for a
# fresh result file. Echoes the last result line; returns 1 if nothing arrives.
test_control() {
    local action=$1
    shift
    out "rm -f $DIR/test_control_result.txt" >/dev/null 2>&1 || true
    out am broadcast --receiver-foreground --user 0 \
        -a "com.optimizer.action.$action" \
        -n "$PKG/.TestControlReceiver" "$@" >/dev/null 2>&1 || true
    local i res
    for i in $(seq 1 10); do
        sleep 1
        res=$(out "cat $DIR/test_control_result.txt 2>/dev/null" | tail -1)
        if [ -n "$res" ]; then
            echo "$res"
            return 0
        fi
    done
    return 1
}

wait_for_file() {
    local path=$1 i
    for i in $(seq 1 20); do
        if out "[ -s $path ] && echo yes" | grep -q yes; then
            return 0
        fi
        sleep 1
    done
    return 1
}

do_start() {
    local label=${1:-} mode cap powered watcher result version res existing deferred duration_min plugged
    check_label "$label"
    need_device
    arm_mode "$label" >/dev/null
    mkdir -p "$OUT"
    [ -n "$(out pm path "$PKG" 2>/dev/null)" ] || die "$PKG is not installed on $SERIAL"

    # The standaloneTest APK must be installed.
    version=$(out dumpsys package "$PKG" | awk '/versionName=/{print $1; exit}')
    if ! out dumpsys package "$PKG" | grep -q "TestControlReceiver"; then
        die "TestControlReceiver missing: install the standaloneTest APK (not release/debug) before running daily-use tests"
    fi

    # Always start from real battery state, never a mock.
    sh_ dumpsys battery reset
    sleep 1
    cap=$(battery_level)
    [ -n "$cap" ] || die "could not read battery level"
    powered=$(battery_powered)
    plugged=0
    if echo "$powered" | grep -qE 'true|1'; then
        plugged=1
    fi
    deferred=${DAILY_USB_DEFERRED:-0}
    duration_min=${DAILY_DURATION_MIN:-1440}
    if [ "$plugged" = "1" ] && [ "$deferred" != "1" ]; then
        die "charger is connected ($(echo $powered | tr '\n' ' ')); unplug it before starting a daily-use arm (or set DAILY_USB_DEFERRED=1 on a USB-only phone so the logger starts the moment USB is unplugged)"
    fi
    if [ "$plugged" = "1" ] && [ "$deferred" = "1" ] && [ "$duration_min" -lt 60 ] 2>/dev/null; then
        die "DAILY_USB_DEFERRED needs the normal 24 h DAILY_DURATION_MIN (got $duration_min); short durations are tooling-only and must be run unplugged"
    fi
    if [ "${DAILY_ALLOW_LOW:-0}" != "1" ] && [ "$cap" -lt 95 ] 2>/dev/null; then
        die "battery is ${cap}%; charge to 95-100% before starting a daily-use arm (or set DAILY_ALLOW_LOW=1 for a short tooling test only)"
    fi

    existing=$(out "[ -e $DIR/daily_${label}_sys.csv ] && echo exists" 2>/dev/null)
    if [ "$existing" = "exists" ]; then
        die "daily_${label}_sys.csv already exists on the phone; use a fresh label (or pull and remove the old file deliberately)"
    fi
    if [ "$(logger_running)" = "yes" ]; then
        die "DailyLoggerService is already running; stop the current label first"
    fi

    out settings put global stay_on_while_plugged_in 0 >/dev/null 2>&1 || true
    mode=$(arm_mode "$label")

    {
        echo "label=$label"
        echo "mode=$mode"
        echo "started_at=$(date -Is)"
        echo "deferred_start=$([ "$deferred" = "1" ] && [ "$plugged" = "1" ] && echo usb_unplug || echo immediate)"
        echo "duration_min=$duration_min"
        echo "serial=$SERIAL"
        echo "version=$version"
        echo "level=$cap"
        echo "battery:"
        battery_dump
        echo "settings:"
        echo "brightness=$(out settings get system screen_brightness)"
        echo "brightness_mode=$(out settings get system screen_brightness_mode)"
        echo "timeout=$(out settings get system screen_off_timeout)"
        echo "stay_on_while_plugged_in=$(out settings get global stay_on_while_plugged_in)"
        echo "auto_time=$(out settings get global auto_time)"
    } > "$OUT/daily_${label}_host_start.txt"

    out pm grant "$PKG" android.permission.POST_NOTIFICATIONS >/dev/null 2>&1 || true

    # Set the arm's Power Mode state through the standaloneTest receiver.
    # QuickRecharge is opened only briefly: some OEM builds drop broadcasts to
    # a background app while another app is in front.
    foreground_app
    res=$(test_control TEST_DAILY_MODE --es mode "$mode" || true)
    if ! echo "$res" | grep -q "daily_mode=$mode"; then
        background_app
        die "could not set daily mode=$mode: ${res:-no result}. Unlock the phone and retry."
    fi
    sleep 1
    if [ "$mode" = "auto" ] && [ "$(watcher_running)" != "yes" ]; then
        # The foreground open normally starts the watcher through AutoStartController.
        foreground_app
    fi
    watcher=$(watcher_running)
    if [ "$mode" = "off" ] && [ "$watcher" = "yes" ]; then
        background_app
        die "Power Mode watcher is still running for baseline $label ($res); stop it before logging"
    fi
    if [ "$mode" = "auto" ] && [ "$watcher" != "yes" ]; then
        background_app
        die "Power Mode watcher is not running for $label ($res); open QuickRecharge once to arm it, then retry"
    fi
    background_app

    if [ "$plugged" = "1" ] && [ "$deferred" = "1" ]; then
        # USB-only workflow: the phone is the computer's hotspot, so adb is
        # available only over USB, and USB also charges the phone. Arm the
        # logger now; it waits for the charger to be physically unplugged and
        # starts the day at that moment (its first CSV row is unplugged), then
        # stops itself after duration_min. The validator rejects any row with
        # charging=true, so a failed unplug cannot be mistaken for evidence.
        sh_ am start-foreground-service -n "$PKG/.DailyLoggerService" --es action start --es label "$label" --ez deferred_start true --ei duration_min "$duration_min"
        sleep 3
        if [ "$(logger_running)" != "yes" ]; then
            echo "Recent crash lines:" >&2
            out "logcat -d -t 300 | grep -E 'AndroidRuntime|DailyLoggerService|FATAL' | tail -20" >&2 || true
            die "daily logger deferred-start service did not stay running"
        fi
        echo "Armed daily-use $label (mode=$mode, level=$cap%, version=$version, watcher=$watcher, logger=yes, deferred=usb-unplug, duration_min=$duration_min)"
        echo "Mode result: $res"
        echo "Now UNPLUG the USB cable. The logger starts the day on the first unplugged reading, runs ${duration_min} min (or until the phone dies at <=10%) and stops itself."
        echo "Keep the phone on battery, use it normally, and do not plug it in until the run finishes."
    else
        sh_ am start-foreground-service -n "$PKG/.DailyLoggerService" --es action start --es label "$label" --ei duration_min "$duration_min"
        if ! wait_for_file "$DIR/daily_${label}_sys.csv"; then
            echo "Daily logger did not write $DIR/daily_${label}_sys.csv." >&2
            echo "Recent crash lines:" >&2
            out "logcat -d -t 300 | grep -E 'AndroidRuntime|DailyLoggerService|FATAL' | tail -20" >&2 || true
            die "daily logger start failed"
        fi
        sleep 2
        echo "Started daily-use $label (mode=$mode, level=$cap%, version=$version, watcher=$watcher, logger=$(logger_running), duration_min=$duration_min)"
        echo "Mode result: $res"
        echo "Latest row: $(latest_row "$label")"
        echo "Logging under $DIR; leave the phone unplugged and use it normally."
    fi
}

do_status() {
    need_device
    local label=${1:-} row
    echo "serial=$SERIAL"
    echo "level=$(battery_level)%"
    echo "powered: $(battery_powered | tr '\n' ' ')"
    echo "watcher=$(watcher_running) logger=$(logger_running)"
    if [ -n "$label" ]; then
        check_label "$label"
        echo "rows=$(out "wc -l < $DIR/daily_${label}_sys.csv 2>/dev/null" | tr -d ' ')"
        echo "latest=$(latest_row "$label")"
        out "cat $DIR/daily_${label}_stop.txt 2>/dev/null"
    else
        out "ls -l $DIR/daily_*_sys.csv 2>/dev/null | tail -10"
    fi
}

do_stop() {
    local label=${1:-} i st res bytes
    check_label "$label"
    need_device
    mkdir -p "$OUT"

    foreground_app
    sh_ am start-foreground-service -n "$PKG/.DailyLoggerService" --es action stop
    for i in $(seq 1 15); do
        out "[ -f $DIR/daily_${label}_stop.txt ] && echo yes" | grep -q yes && break
        sleep 1
    done
    if ! out "[ -f $DIR/daily_${label}_stop.txt ] && echo yes" | grep -q yes; then
        background_app
        die "did not see daily_${label}_stop.txt after stopping the logger"
    fi

    st=$(test_control TEST_STATUS || true)
    if echo "$st" | grep -q "active=true"; then
        res=$(test_control TEST_END_SESSION || true)
        echo "Ended active session: ${res:-no result}"
        sleep 2
    else
        echo "No active session at stop: ${st:-no status}"
    fi
    background_app

    for suffix in sys.csv meta.txt stop.txt; do
        timeout 120 "$ADB" -s "$SERIAL" pull "$DIR/daily_${label}_${suffix}" "$OUT/" >/dev/null 2>&1 || true
    done
    if [ ! -s "$OUT/daily_${label}_sys.csv" ]; then
        die "could not pull daily_${label}_sys.csv from $SERIAL"
    fi
    bytes=$(wc -c < "$OUT/daily_${label}_sys.csv" | tr -d ' ')
    echo "Stopped and pulled daily-use $label into $OUT (sys.csv $bytes bytes)"
    python3 "$REPORT" validate "$OUT/daily_${label}_sys.csv" || true
}

do_report() {
    mkdir -p "$OUT"
    python3 "$REPORT" report "$OUT" "$@"
}

do_normal() {
    need_device
    foreground_app
    res=$(test_control TEST_DAILY_MODE --es mode normal || true)
    background_app
    echo "Normal mode result: ${res:-no result}; watcher=$(watcher_running) logger=$(logger_running)"
}

cmd=${1:-}
shift || true
case "$cmd" in
    start) do_start "$@" ;;
    status) do_status "$@" ;;
    stop) do_stop "$@" ;;
    report) do_report "$@" ;;
    normal) do_normal "$@" ;;
    *)
        echo "Usage: $0 start <A1|A2|B1|B2> | status [label] | stop <label> | report | normal" >&2
        exit 2
        ;;
esac
