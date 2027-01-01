# Invalid attempt 4 — A1, 31 Dec 2026 15:38 → 1 Jan 2027 08:47 WAT (not evidence)

A clean A1 restart on the old v8.4 standaloneTest APK (CI `52883725895`,
SHA-256 `6f0dbc3a…`) after the Battery Lab No Restrictions fix, Phone Master
temporarily disabled and `pm clear com.optimizer`. Started from **98%
unplugged** at **31 Dec 2026 15:38:49 WAT** (host record 15:38:41), mode=off,
watcher paused, logger running.

The discharge was clean for 16.58 h: **834 pre-charging rows** from 15:38:49
to 1 Jan 2027 08:13:39 WAT, battery 98% → 15%, screen-on 2.4642 h, unlocks 0.
Then the phone was plugged into the laptop USB at about **08:15 WAT** on
1 Jan 2027 (while the host was being reconnected/brought back online). USB
charging wrote **40 `charging=true` rows** from 08:15:31 to 08:47:50 (battery
rose 15% → 25%; short discharge blips while plugged are also present).

The run was stopped at 08:47:50 WAT with `tools/daily_ab.sh stop A1` and
archived here. The pulled log is **882 rows / 17.1504 h**; the validator
(`daily_A1_validate.json`) reports:

- `40 charging row(s): mid-run charging; repeat the day`
- `duration 17.15 h < 23 h and end cap 25% > 10%`
- `valid: false`

**Not evidence.** A daily day must have no charging rows and must reach 24 h
or end at ≤10%. The clean 16.58 h segment is kept only as an operational
record and cannot be used as a daily baseline.

Files: `daily_A1_sys.csv`, `daily_A1_meta.txt`, `daily_A1_stop.txt`,
`daily_A1_host_start.txt`, `daily_A1_validate.json`.

After this attempt the phone-side daily files were removed and app data was
cleared. On 1 Jan 2027 at 08:57 WAT the old APK was uninstalled
and the newer standaloneTest APK from CI `52964500376` (SHA-256
`f9d83bd9e2e725aca75ccf7b1676a71ee8a10669ef4fdd8d5df8eb18ab4ed6d5`, same
v8.4 code 16) was installed fresh with `POST_NOTIFICATIONS` granted. That
build adds `--ez deferred_start true` / `--ei duration_min 1440`: it can be
armed while plugged at ≥95%, starts the CSV on the first unplugged reading,
and stops itself after 24 h (or earlier at ≤10% on a handler tick).

Lesson: **never leave the USB/laptop cable connected during a daily run** —
USB both provides adb/tethering and charges the phone. Use the deferred
workflow, unplug immediately after arming, and keep the host online through
the phone's Wi-Fi hotspot (TCP adb) for the rest of the day. The host
watcher must not plug anything in; it should stop via TCP adb.
