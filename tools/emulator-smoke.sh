#!/usr/bin/env bash
# Virtual-device smoke test for QuickRecharge (formerly Optimizer).
# Runs on an Android emulator (AOSP / Google APIs) inside CI.
# Usage: tools/emulator-smoke.sh <path-to-standaloneTest.apk>
set -euo pipefail
APK="${1:?apk path required}"
PKG="com.quickrecharge.app"
NS="com.optimizer"

on_exit() {
  code=$?
  if [ "$code" -ne 0 ]; then
    echo "SMOKE FAILED (exit $code): pid='$(adb shell pidof "$PKG" || true)'"
    adb shell dumpsys activity activities > /tmp/activities.txt || true
    grep -E "ResumedActivity|FocusedActivity" /tmp/activities.txt || true
    adb logcat -d -b crash | tail -60 || true
    adb logcat -d -b all | grep -iE "lowmemorykiller|lmkd|am_kill|am_proc_died" | tail -40 || true
    adb logcat -d -t 300 | grep -iE "$PKG|ActivityManager|ActivityTaskManager" | tail -60 || true
  fi
}
trap on_exit EXIT

# Read all of dumpsys before matching: with pipefail, `adb | grep -q` can fail
# on a match, because grep exits early and adb gets a broken pipe.
in_activities() {
  local out
  out="$(adb shell dumpsys activity activities)"
  [[ "$out" == *"$1"* ]]
}

echo "== waiting for emulator =="
adb wait-for-device
for i in $(seq 1 90); do
  booted="$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')"
  if [ "$booted" = "1" ]; then break; fi
  sleep 2
done
adb shell getprop sys.boot_completed
adb shell getprop ro.build.version.sdk
adb shell getprop ro.product.manufacturer
adb shell getprop ro.product.model

adb shell settings put global window_animation_scale 0 || true
adb shell settings put global transition_animation_scale 0 || true
adb shell settings put global animator_duration_scale 0 || true

SDK="$(adb shell getprop ro.build.version.sdk | tr -d '\r')"

echo "== install =="
# Streamed installs can hang on the Android 7 emulator.
adb install --no-streaming -r "$APK"

echo "== grant setup permissions =="
if [ "$SDK" -ge 33 ]; then
  adb shell pm grant "$PKG" android.permission.POST_NOTIFICATIONS >/dev/null || true
fi
adb shell dumpsys deviceidle whitelist +"$PKG" >/dev/null || true
adb shell appops set "$PKG" WRITE_SETTINGS allow || true
adb shell settings put system screen_brightness_mode 0 || true
adb shell settings put system screen_brightness 120 || true

echo "== launch =="
adb shell am start -W -n "$PKG/$NS.MainActivity"
sleep 4
PID="$(adb shell pidof "$PKG" | tr -d '\r')"
test -n "$PID"
in_activities "$PKG/$NS.MainActivity"

echo "memory: $(adb shell cat /proc/meminfo | grep -E "MemTotal|MemAvailable" | tr -s " \r\n" " ")"
adb shell dumpsys meminfo "$PKG" | grep -E "TOTAL" | head -2 || true

echo "== enable accessibility service =="
for attempt in 1 2 3; do
  adb shell settings put secure enabled_accessibility_services "$PKG/$NS.blocker.BlockerService"
  adb shell settings put secure accessibility_enabled 1
  sleep 3
  ACC="$(adb shell settings get secure accessibility_enabled | tr -d '\r')"
  if [ "$ACC" = "1" ] && adb shell dumpsys accessibility | grep -qE "BlockerService|QuickRecharge app blocker"; then
    break
  fi
  adb shell settings put secure accessibility_enabled 0
  sleep 1
done
ACC="$(adb shell settings get secure accessibility_enabled | tr -d '\r')"
if [ "$ACC" != "1" ] || ! adb shell dumpsys accessibility | grep -qE "BlockerService|QuickRecharge app blocker"; then
  echo "FAIL: accessibility service did not bind"
  adb shell "echo ACC=\$(settings get secure accessibility_enabled) SVC=\$(settings get secure enabled_accessibility_services)"
  adb shell dumpsys accessibility | head -80
  exit 1
fi

echo "== background crash must not open CrashActivity over another app =="
adb shell am start -W -n com.android.settings/.Settings >/dev/null 2>&1 || \
  adb shell am start -a android.settings.SETTINGS >/dev/null 2>&1 || true
sleep 2
adb shell am crash "$PKG" >/dev/null 2>&1 || true
sleep 2
if in_activities "CrashActivity"; then
  echo "FAIL: CrashActivity opened while app was in background"
  exit 1
fi
adb shell am start -W -n "$PKG/$NS.MainActivity"
sleep 3
adb shell pidof "$PKG" | tr -d '\r' | grep -q .
in_activities "$PKG/$NS.MainActivity"

echo "== crash buffer =="
adb logcat -d -b crash | grep -i "$PKG" || true

echo "EMULATOR SMOKE OK ($(adb shell getprop ro.build.version.release | tr -d '\r'))"
