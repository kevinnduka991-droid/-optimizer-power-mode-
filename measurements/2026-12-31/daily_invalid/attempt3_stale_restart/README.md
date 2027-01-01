# Invalid attempt 3 — stale logger prefs after the force-stop (not evidence)

Immediately after disabling Phone Master, `tools/daily_ab.sh start A1` was run
again at 15:37:49 WAT from 98% unplugged. The first row showed
`elapsed_s=1082` and `screen_on_ms=236235` even though the service had just
started, and `daily_A1_meta.txt` recorded `started_at=2026-12-31T15:19:47+0100`
(the killed attempt-2 start time). Phone Master's force-stop had killed
`DailyLoggerService` without clearing its `KEY_ACTIVE`/`KEY_STARTED_AT`/
`KEY_SCREEN_ON_MS` preferences, so restarting with the same label `A1` made
`begin()` take the "same label" resume path. Only one row was written before
the CPU slept.

Fix: clear the app's data with `pm clear com.optimizer` (or reset the prefs)
before restarting after any force-stop, remove the phone-side `daily_A1_*`
files and restart from a clean state. (The logger also only writes while the
CPU is awake on this no-wake-lock build; deep-sleep gaps are expected.)
