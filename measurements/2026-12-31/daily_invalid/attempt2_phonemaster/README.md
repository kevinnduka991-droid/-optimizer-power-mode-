# Invalid attempt 2 — A1, 31 Dec 2026 15:19–15:24 WAT (not evidence)

A clean restart of A1 after setting Battery Lab → Power Saving Management for
Apps → QuickRecharge → **No Restrictions** and Phone Master → App Launch →
QuickRecharge → **Allowed**. Started 15:19:47 WAT from 99% unplugged, mode
off, logger running. Rows were written every 60 s with the launcher in front
and the UID cgroup was no longer frozen (`cgroup.freeze=0`).

However, the moment the screen was switched off at 15:23:43 WAT the Transsion
**Phone Master** cleanup job ran (`logcat`: `E/a (21655): start cleanup job`
at 15:23:43.236, `phonemaster_log(21655): SystemClean ...` at 15:23:44.388)
and force-stopped QuickRecharge: `dumpsys activity exit-info com.optimizer`
records `timestamp=2026-12-31 15:23:44.500 reason=10 (USER REQUESTED)
subreason=23 (STOP APP) description=fully stop com.optimizer/0 by user
request state=empty`. The logger therefore stopped after 6 rows (236 s,
max gap 60 s) — an invalid day.

This was **not** the Battery Lab freezer (cgroup.freeze stayed 0 before the
kill). It is Phone Master's lock-screen cleanup. The Phone Master UI could
not be reached because the screen had securely locked (PIN/password), so for
the test the `com.transsion.phonemaster` package was temporarily disabled
with `pm disable-user --user 0 com.transsion.phonemaster` (re-enable it with
`pm enable com.transsion.phonemaster` after the daily-use runs). With Phone
Master disabled, explicit standaloneTest broadcasts and
`am start-foreground-service` still work while the keyguard is locked/asleep
(`TEST_STATUS` returned `status active=false level=98 watcher=false`).

Files kept here: `daily_A1_host_start.txt`, `daily_A1_sys.csv`,
`daily_A1_meta.txt`. Phone-side files were removed and A1 restarted at 98%
unplugged. Lesson for the product: the Transsion OEM guide must tell users
to exempt QuickRecharge from **both** Battery Lab app power-saving
(Intelligent Management → No Restrictions), Phone Master App Launch
(Auto-start → Allowed), and Phone Master **Lock screen cleanup** (or lock
the app in recents / disable that cleanup feature).
