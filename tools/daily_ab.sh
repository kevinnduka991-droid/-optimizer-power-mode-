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
# Use one label per day/run: A1, A2 (baseline days), B1, B2 (Power Mode days).
# See measurements/2026-12-31/DAILY_USE_PROTOCOL.md for the full protocol.

set -u

ADB=${ADB:-/home/kevin/.cache/platform-tools-dl/platform-tools/adb}
OUT=${DAILY_OUT:-/home/kevin/battery-optimisation/measurements/2026-12-31/daily}
DIR=/sdcard/Android/data/com.optimizer/files
REPORT=/home/kevin/battery-optimisation/tools/daily_use_report.py
PKG=com.optimizer

die() { echo "ERROR: $*" >&2; exit 1; }
need_device() {
    if [ -n "${ADB_SERIAL:-}" ]; then
        SERIAL=$ADB_SERIAL
        return 0
    fi
    local list count
    list=$("$ADB" devices 2>/dev/null | awk 'NR>1 && $2=="device" {print $1}')
    count=$(printf '%s\n' "$list" | grep -c . || true)
    if [ "$count" -eq 0 ]; then
        die "no adb device online. Connect Wi-Fi adb, or set ADB_SERIAL=ip:port."
    fi
    if [ "$count" -gt 1 ]; then
        die "multiple adb devices online; set ADB_SERIAL=<serial>. Devices: $(echo $list)"
    fi
    SERIAL=$list
}
adb_() { timeout 60 "$ADB" -s "$SERIAL" "$@"; }
sh_() { timeout 60 "$ADB" -s "$SERIAL" shell "$@"; }
out() { timeout 60 "$ADB" -s "$SERIAL" shell "$@" 2>/dev/null | tr -d '\r'; }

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

wait_for_logger() {
    local label=$1 i
    for i in $(seq 1 20); do
        if out "[ -s $DIR/daily_${label}_sys.csv ] && echo yes" | grep -q yes; then
            return 0
        fi
        sleep 1
    done
    return 1
}

do_start() {
    local label=${1:-} mode cap powered watcher result version
    check_label "$label"
    need_device
    arm_mode "$label" >/dev/null
    mkdir -p "$OUT"
    [ -n "$(out pm path "$PKG" 2>/dev/null)" ] || die "$PKG is not installed on $SERIAL"

    # Always start from real battery state, never a mock.
    sh_ dumpsys battery reset >/dev/null 2>&1 || true
    sleep 1
    cap=$(battery_level)
    [ -n "$cap" ] || die "could not read battery level"
    powered=$(battery_powered)
    if echo "$powered" | grep -qE 'true|1'; then
        die "charger is connected ($(echo $powered | tr '\n' ' ')); unplug it before starting a daily-use arm"
    fi
    if [ "${DAILY_ALLOW_LOW:-0}" != "1" ] && [ "$cap" -lt 95 ] 2>/dev/null; then
        die "battery is ${cap}%; charge to 95-100% before starting a daily-use arm (or set DAILY_ALLOW_LOW=1 for a short tooling test only)"
    fi

    out settings put global stay_on_while_plugged_in 0 >/dev/null 2>&1 || true
    mode=$(arm_mode "$label")
    version=$(out dumpsys package "$PKG" | awk '/versionName=/{print $1; exit}')

    {
        echo "label=$label"
        echo "mode=$mode"
        echo "started_at=$(date -Is)"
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

    # Set the arm's Power Mode state through the standaloneTest receiver.
    sh_ "am broadcast -n $PKG/.TestControlReceiver -a com.optimizer.action.TEST_DAILY_MODE --es mode $mode" >/dev/null 2>&1 || true
    sleep 2
    if [ "$mode" = "auto" ]; then
        # A background broadcast can be refused an FGS start on Android 15.
        # Opening the app once arms the watcher through its normal foreground path.
        if [ "$(watcher_running)" != "yes" ]; then
            sh_ "am start -n $PKG/.MainActivity" >/dev/null 2>&1 || true
            sleep 5
            sh_ "input keyevent 3" >/dev/null 2>&1 || true
            sleep 2
        fi
    fi
    sleep 1
    watcher=$(watcher_running)
    if [ "$mode" = "off" ] && [ "$watcher" = "yes" ]; then
        die "Power Mode watcher is still running for baseline $label; stop it before logging"
    fi
    if [ "$mode" = "auto" ] && [ "$watcher" != "yes" ]; then
        echo "WARNING: watcher not running yet for $label; open QuickRecharge once before starting the day." >&2
    fi

    sh_ "am start-foreground-service -n $PKG/.DailyLoggerService --es action start --es label $label" >/dev/null 2>&1 || true
    if ! wait_for_logger "$label"; then
        echo "Daily logger did not write $DIR/daily_${label}_sys.csv." >&2
        echo "Recent app crash lines:" >&2
        out "logcat -d -t 200 | grep -E 'AndroidRuntime|DailyLoggerService' | tail -20" >&2 || true
        die "daily logger start failed"
    fi
    sleep 2
    result=$(out "cat $DIR/test_control_result.txt 2>/dev/null")
    echo "Started daily-use $label (mode=$mode, level=$cap%, watcher=$watcher, logger=$(logger_running))"
    echo "Control result: ${result:-unavailable}"
    echo "Latest row: $(latest_row "$label")"
    echo "Logging under $DIR; leave the phone unplugged and use it normally."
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
        echo "stop=$(out "cat $DIR/daily_${label}_stop.txt 2>/dev/null")"
    else
        out "ls -l $DIR/daily_*_sys.csv 2>/dev/null | tail -10"
    fi
}

do_stop() {
    local label=${1:-} i st
    check_label "$label"
    need_device
    mkdir -p "$OUT"
    sh_ "am start-foreground-service -n $PKG/.DailyLoggerService --es action stop" >/dev/null 2>&1 || true
    for i in $(seq 1 10); do
        out "[ -f $DIR/daily_${label}_stop.txt ] && echo yes" | grep -q yes && break
        sleep 1
    done
    sh_ "am broadcast -n $PKG/.TestControlReceiver -a com.optimizer.action.TEST_STATUS" >/dev/null 2>&1 || true
    sleep 1
    st=$(out "cat $DIR/test_control_result.txt 2>/dev/null")
    if echo "$st" | grep -q "active=true"; then
        sh_ "am broadcast -n $PKG/.TestControlReceiver -a com.optimizer.action.TEST_END_SESSION" >/dev/null 2>&1 || true
        sleep 2
    fi
    for suffix in sys.csv meta.txt stop.txt; do
        adb_ pull "$DIR/daily_${label}_${suffix}" "$OUT/" >/dev/null 2>&1 || true
    done
    if [ ! -s "$OUT/daily_${label}_sys.csv" ]; then
        die "could not pull daily_${label}_sys.csv"
    fi
    echo "Stopped and pulled daily-use $label into $OUT"
    python3 "$REPORT" validate "$OUT/daily_${label}_sys.csv" || true
}

do_report() {
    mkdir -p "$OUT"
    python3 "$REPORT" report "$OUT" "${@}"
}

do_normal() {
    need_device
    sh_ "am broadcast -n $PKG/.TestControlReceiver -a com.optimizer.action.TEST_DAILY_MODE --es mode normal" >/dev/null 2>&1 || true
    sleep 2
    if [ "$(watcher_running)" != "yes" ]; then
        sh_ "am start -n $PKG/.MainActivity" >/dev/null 2>&1 || true
        sleep 5
        sh_ "input keyevent 3" >/dev/null 2>&1 || true
        sleep 2
    fi
    echo "Power Mode state normal; watcher=$(watcher_running) logger=$(logger_running)"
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
