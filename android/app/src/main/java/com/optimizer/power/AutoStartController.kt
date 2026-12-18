package com.optimizer.power

import android.content.Context
import android.os.SystemClock
import com.optimizer.Diag
import com.optimizer.Store
import com.optimizer.blocker.AppCatalog
import com.optimizer.license.LicenseManager

/**
 * Keeps the foreground watcher alive only when it can do its job:
 *  - the licence is active (release) or this is a debug build, and
 *  - the blocker is enabled, or a session is already running so the user can
 *    still end it and have settings restored.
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
            if (Store.isActive(context)) {
                return true
            }
            AppCatalog.isAccessibilityEnabled(context)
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
            } else if (PowerService.isRunning) {
                PowerService.stop(context)
            }
        } catch (_: Throwable) {
            // Background FGS start limits can refuse this when called from a
            // background context. The next foreground refresh or boot retries.
            Diag.record(context, "watcher_start_blocked")
        }
    }
}
