package com.optimizer

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.optimizer.blocker.BlockerService
import com.optimizer.license.LicenseManager
import com.optimizer.power.AutoStartController
import com.optimizer.power.AutoStartPolicy
import com.optimizer.power.BatteryReader
import com.optimizer.power.PowerController
import com.optimizer.power.PowerPolicy
import com.optimizer.power.PowerService
import java.io.File

/**
 * Test-only control surface for the unplugged 10-hour drain runs.
 *
 * Lives in the standaloneTest source set and is merged into the manifest only
 * for that non-distributed test APK. It lets the host start and end a real
 * Power Mode session while the phone's secure lock screen is up, using the
 * exact same Store/PowerController/PowerService path as the UI button. Release
 * and debug builds have no receiver and no test control.
 */
class TestControlReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val result = StringBuilder()
        try {
            if (!context.resources.getBoolean(R.bool.license_test_bypass)) {
                result.append("ignored: not the standaloneTest build")
                return
            }
            val app = context.applicationContext
            when (intent.action) {
                ACTION_START -> startSession(app, result)
                ACTION_END -> endSession(app, result)
                ACTION_STATUS -> status(app, result)
                ACTION_DAILY_MODE -> dailyMode(app, intent, result)
                else -> result.append("ignored: unknown action ${intent.action}")
            }
        } catch (t: Throwable) {
            result.append("error: ${t.javaClass.simpleName}: ${t.message}")
            try {
                Diag.record(context, "test_control_failed")
            } catch (_: Throwable) {
            }
        } finally {
            try {
                val dir = context.getExternalFilesDir(null) ?: context.filesDir
                File(dir, "test_control_result.txt").writeText(result.toString() + "\n")
            } catch (_: Throwable) {
            }
        }
    }

    private fun startSession(context: Context, result: StringBuilder) {
        if (Store.isActive(context)) {
            status(context, result)
            result.append("already_active")
            return
        }
        Store.setWatcherPaused(context, false)
        if (!LicenseManager.isUnlocked(context)) {
            result.append("error: locked")
            Diag.record(context, "session_start_locked")
            return
        }
        val reading = BatteryReader.read(context)
        if (reading == null) {
            result.append("error: battery_unavailable")
            Diag.record(context, "battery_read_failed")
            return
        }
        val (level, charging) = reading
        val snapshot = PowerController.snapshot(context)
        if (snapshot != null) {
            Store.saveSnapshot(context, snapshot)
        } else {
            Diag.record(context, "write_settings_missing")
        }
        Store.startSession(
            context,
            startLevel = level,
            targetMinutes = PowerPolicy.TARGET_MINUTES,
            autoStarted = false,
            charging = charging,
        )
        Store.setAutoSuppressed(context, false)
        Store.clearSamples(context)
        Store.addSample(context, level, charging)
        PowerService.start(context)
        Diag.record(context, "session_started")
        try {
            context.sendBroadcast(
                Intent(BlockerService.ACTION_BLOCKER_STATE_CHANGED).setPackage(context.packageName),
            )
        } catch (_: Throwable) {
        }
        EventBus.emit("optimizerStatus")
        result.append("started level=$level charging=$charging")
    }

    private fun endSession(context: Context, result: StringBuilder) {
        if (!Store.isActive(context)) {
            status(context, result)
            result.append("already_inactive")
            return
        }
        val reading = BatteryReader.read(context)
        val level = reading?.first
        if (reading != null) {
            Store.addSample(context, reading.first, reading.second)
            Store.noteBatteryForSession(context, reading.second)
        }
        Store.setAutoSuppressed(
            context,
            level == null || level <= AutoStartPolicy.LEVEL,
        )
        Store.endSession(context)
        PowerController.restore(context)
        AutoStartController.sync(context)
        if (PowerService.isRunning && AutoStartController.shouldRun(context)) {
            PowerService.refresh(context)
        }
        Diag.record(context, "session_ended")
        try {
            context.sendBroadcast(
                Intent(BlockerService.ACTION_BLOCKER_STATE_CHANGED).setPackage(context.packageName),
            )
        } catch (_: Throwable) {
        }
        EventBus.emit("optimizerStatus")
        result.append("ended level=${level ?: "unknown"}")
    }

    /**
     * Test-only arm setup for the realistic daily-use A/B.
     *  off    = Power Mode off: end any session, stop the watcher
     *  auto   = normal Power Mode: watcher armed, auto-start at exactly 30%
     *  normal = clear test pauses/suppression and leave the watcher running
     */
    private fun dailyMode(context: Context, intent: Intent, result: StringBuilder) {
        val mode = intent.getStringExtra("mode")?.lowercase() ?: "normal"
        when (mode) {
            "off" -> {
                if (Store.isActive(context)) {
                    endSession(context, result)
                }
                Store.setWatcherPaused(context, true)
                Store.setAutoSuppressed(context, false)
                AutoStartController.sync(context)
                result.append("daily_mode=off watcher_paused=true")
            }
            "auto" -> {
                if (Store.isActive(context)) {
                    endSession(context, result)
                }
                Store.setWatcherPaused(context, false)
                Store.setAutoSuppressed(context, false)
                AutoStartController.sync(context)
                result.append("daily_mode=auto watcher_paused=false")
            }
            "normal" -> {
                Store.setWatcherPaused(context, false)
                Store.setAutoSuppressed(context, false)
                AutoStartController.sync(context)
                result.append("daily_mode=normal watcher_paused=false")
            }
            else -> result.append("ignored: unknown daily mode $mode")
        }
        EventBus.emit("optimizerStatus")
    }

    private fun status(context: Context, result: StringBuilder) {
        val active = Store.isActive(context)
        val session = Store.session(context)
        val reading = BatteryReader.read(context)
        result.append(
            "status active=$active level=${reading?.first ?: "unknown"} " +
                "startLevel=${session?.startLevel ?: "none"} " +
                "elapsedMinutes=${if (active) Store.elapsedMinutes(context) else 0} " +
                "watcher=${PowerService.isRunning}",
        )
    }

    companion object {
        const val ACTION_START = "com.optimizer.action.TEST_START_SESSION"
        const val ACTION_END = "com.optimizer.action.TEST_END_SESSION"
        const val ACTION_STATUS = "com.optimizer.action.TEST_STATUS"
        const val ACTION_DAILY_MODE = "com.optimizer.action.TEST_DAILY_MODE"
    }
}
