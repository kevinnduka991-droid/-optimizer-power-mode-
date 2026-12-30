package com.optimizer.power

import android.content.Context
import android.os.SystemClock
import com.optimizer.Diag
import com.optimizer.EventBus
import com.optimizer.Store
import com.optimizer.license.LicenseManager

/**
 * Keeps the foreground watcher alive when it can do its job:
 *  - the licence is active (release) or this is a debug build, and
 *  - Delete my data has not paused the watcher.
 *
 * Safe mode is the default and needs no accessibility service, so the 30%
 * watcher and an active session run without giving Android accessibility
 * access. Strict app blocking is optional.
 */
object AutoStartController {
    @Volatile
    private var lastStartAttempt = 0L

    fun shouldRun(context: Context): Boolean {
        return try {
            if (Store.isWatcherPaused(context)) {
                return false
            }
            if (!LicenseManager.isUnlocked(context)) {
                return false
            }
            true
        } catch (_: Throwable) {
            Diag.record(context, "watcher_check_failed")
            false
        }
    }

    fun sync(context: Context) {
        try {
            if (shouldRun(context)) {
                if (!PowerService.isRunning) {
                    val now = SystemClock.uptimeMillis()
                    if (now - lastStartAttempt >= 1_000L) {
                        lastStartAttempt = now
                        PowerService.start(context)
                    }
                }
            } else {
                // Locked (trial ended) or paused: stop any active session so
                // the phone settings are restored and no phantom session stays
                // marked active after the trial ends.
                try {
                    if (Store.isActive(context)) {
                        PowerController.restore(context)
                        Store.endSession(context)
                        val locked = try {
                            !LicenseManager.isUnlocked(context)
                        } catch (_: Throwable) {
                            false
                        }
                        Diag.record(
                            context,
                            if (locked) "session_ended_license_locked" else "session_ended_watcher_paused",
                        )
                        EventBus.emit("optimizerStatus")
                    }
                } catch (_: Throwable) {
                    Diag.record(context, "session_stop_failed")
                }
                if (PowerService.isRunning) {
                    PowerService.stop(context)
                }
            }
        } catch (_: Throwable) {
            // Background FGS start limits can refuse this when called from a
            // background context. The next foreground refresh or boot retries.
            Diag.record(context, "watcher_start_blocked")
        }
    }
}
