# Invalid attempt 1 — A1, 31 Dec 2026 14:57–15:19 WAT (not evidence)

This was the first start of A1 on the fresh v8.4 standaloneTest APK
(CI `52883725895`, SHA-256 `6f0dbc3a…`), started over TCP adb after the phone
was unplugged at 14:57:23 WAT, 100% battery, unplugged.

It was stopped 21 minutes later and is **not evidence**. Reason: the Itel
A673L / Android 15 (Transsion HiOS) default per-app battery setting
“Battery Lab → Power saving management for apps → QuickRecharge →
Intelligent Management” put the app’s UID cgroup into the HiOS **Hiber**
freezer whenever another app or the launcher was in front — even though
`DailyLoggerService` was a running `specialUse` foreground service and
`dumpsys activity processes` reported `curProcState=4` (FGS),
`hasForegroundServices=true` and `isFrozen=false`.

Evidence gathered on the phone during the attempt:

- `/sys/fs/cgroup/uid_10382/cgroup.freeze` was `1` and
  `/sys/fs/cgroup/uid_10382/pid_<pid>/cgroup.events` showed `frozen 1` while
  the launcher/WhatsApp was in front; it became `0` again when MainActivity
  came to the foreground.
- The logger wrote rows only while QuickRecharge was in the foreground:
  CSV row timestamps 14:57:35, 15:01:11, 15:02:11, 15:06:24, 15:08:22,
  15:10:07, 15:12:15, 15:14:01 and a stopped row at 15:19 — long gaps while
  other apps were used (max gap 382 s in this short attempt, and the missing
  screen/unlock events mean the day is incomplete).
- Adding `com.optimizer` to the AOSP Doze whitelist (`cmd deviceidle
  whitelist +com.optimizer`) did **not** stop the freeze.
- Enabling QuickRecharge in Phone Master → App Launch (Auto-start) alone did
  **not** stop the freeze either.
- The fix was the phone’s normal per-app battery control:
  **Battery Lab → Power Saving Management for Apps → QuickRecharge → No
  Restrictions** (plus Phone Master → App Launch → QuickRecharge allowed).
  After that, `cgroup.freeze` stayed `0` with the launcher in front and the
  logger wrote its 60 s row while backgrounded (verified 15:18 WAT with the
  screen timeout temporarily 180 s and restored to 15 s afterwards).

Files kept here: `daily_A1_host_start.txt`, `a1_arm.log` (unplug wait +
start output) and the pulled `daily_A1_sys.csv`, `daily_A1_meta.txt`,
`daily_A1_stop.txt`. The phone-side files were removed and the fresh A1
restarted at 15:19 WAT from 99% unplugged.

Lesson for the product: on Itel/Tecno/Infinix HiOS the default “Intelligent
Management” can freeze the app in the background despite a foreground
service; users (and the daily-use test phone) must select **No Restrictions**
for QuickRecharge in Battery Lab’s per-app power saving management, not only
auto-start. This should be reflected in the Transsion OEM guide.
