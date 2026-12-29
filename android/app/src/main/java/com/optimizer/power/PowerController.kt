package com.optimizer.power

import android.app.ActivityManager
import android.content.Context
import android.os.Process
import android.provider.Settings
import com.optimizer.Diag
import com.optimizer.SettingsSnapshot
import com.optimizer.Store
import com.optimizer.blocker.AppCatalog

/**
 * Thin, defensive wrapper around the two system settings Power Mode is
 * allowed to touch. It never writes a value that makes the phone brighter or
 * keeps the screen on longer than the user's own configuration.
 */
object PowerController {
    fun canWrite(context: Context): Boolean {
        return try {
            Settings.System.canWrite(context)
        } catch (_: Throwable) {
            false
        }
    }

    /** Reads the phone's live brightness/timeout without changing anything. */
    fun currentSettings(context: Context): SettingsSnapshot? {
        return try {
            val resolver = context.contentResolver
            SettingsSnapshot(
                brightness = Settings.System.getInt(
                    resolver,
                    Settings.System.SCREEN_BRIGHTNESS,
                    128,
                ).coerceIn(1, 255),
                brightnessMode = Settings.System.getInt(
                    resolver,
                    Settings.System.SCREEN_BRIGHTNESS_MODE,
                    Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL,
                ),
                timeout = Settings.System.getInt(
                    resolver,
                    Settings.System.SCREEN_OFF_TIMEOUT,
                    60_000,
                ).coerceIn(5_000, 1_800_000),
            )
        } catch (_: Throwable) {
            Diag.record(context, "settings_read_failed")
            null
        }
    }

    fun snapshot(context: Context): SettingsSnapshot? {
        if (!canWrite(context)) {
            return null
        }
        return currentSettings(context)
    }

    /** Applies one policy decision; returns how many settings changed. */
    fun apply(context: Context, decision: PolicyDecision): Int {
        if (!canWrite(context)) {
            return 0
        }
        val original = Store.snapshot(context) ?: snapshot(context) ?: return 0
        var changed = 0
        try {
            val resolver = context.contentResolver
            val currentMode = Settings.System.getInt(
                resolver,
                Settings.System.SCREEN_BRIGHTNESS_MODE,
                Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL,
            )
            if (currentMode != Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL) {
                val wrote = Settings.System.putInt(
                    resolver,
                    Settings.System.SCREEN_BRIGHTNESS_MODE,
                    Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL,
                )
                val after = Settings.System.getInt(
                    resolver,
                    Settings.System.SCREEN_BRIGHTNESS_MODE,
                    currentMode,
                )
                if (!wrote || after != Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL) {
                    Diag.record(context, "brightness_mode_apply_failed")
                } else {
                    changed++
                }
            }

            // Never brighter than the user's own setting.
            val targetBrightness = PowerPolicy.effectiveBrightness(
                original.brightness,
                decision.brightness,
            )
            val currentBrightness = Settings.System.getInt(
                resolver,
                Settings.System.SCREEN_BRIGHTNESS,
                128,
            )
            if (kotlin.math.abs(currentBrightness - targetBrightness) > 1) {
                val wrote = Settings.System.putInt(
                    resolver,
                    Settings.System.SCREEN_BRIGHTNESS,
                    targetBrightness,
                )
                val after = Settings.System.getInt(
                    resolver,
                    Settings.System.SCREEN_BRIGHTNESS,
                    currentBrightness,
                )
                if (!wrote || kotlin.math.abs(after - targetBrightness) > 1) {
                    Diag.record(context, "brightness_apply_failed")
                } else {
                    changed++
                }
            }

            // Never longer than the user's own timeout.
            val targetTimeout = PowerPolicy.effectiveTimeoutMs(
                original.timeout,
                decision.screenTimeoutMs,
            )
            val currentTimeout = Settings.System.getInt(
                resolver,
                Settings.System.SCREEN_OFF_TIMEOUT,
                60_000,
            )
            if (kotlin.math.abs(currentTimeout - targetTimeout) > 500) {
                val wrote = Settings.System.putInt(
                    resolver,
                    Settings.System.SCREEN_OFF_TIMEOUT,
                    targetTimeout,
                )
                val after = Settings.System.getInt(
                    resolver,
                    Settings.System.SCREEN_OFF_TIMEOUT,
                    currentTimeout,
                )
                if (!wrote || kotlin.math.abs(after - targetTimeout) > 500) {
                    Diag.record(context, "timeout_apply_failed")
                } else {
                    changed++
                }
            }
        } catch (_: SecurityException) {
            Diag.record(context, "settings_write_denied")
        } catch (_: Throwable) {
            Diag.record(context, "settings_write_failed")
        }
        return changed
    }

    fun restore(context: Context): Boolean {
        val original = Store.snapshot(context) ?: return false
        if (!canWrite(context)) {
            Store.clearSnapshot(context)
            Diag.record(context, "settings_restore_denied")
            return false
        }
        return try {
            val resolver = context.contentResolver
            Settings.System.putInt(
                resolver,
                Settings.System.SCREEN_BRIGHTNESS_MODE,
                original.brightnessMode,
            )
            Settings.System.putInt(
                resolver,
                Settings.System.SCREEN_BRIGHTNESS,
                original.brightness,
            )
            Settings.System.putInt(
                resolver,
                Settings.System.SCREEN_OFF_TIMEOUT,
                original.timeout,
            )
            Store.clearSnapshot(context)
            Diag.record(context, "settings_restored")
            true
        } catch (_: Throwable) {
            Diag.record(context, "settings_restore_failed")
            false
        }
    }

    /**
     * Best effort, and honest about its limits: Android only lets us kill
     * cached background processes, and newer versions expose few of them.
     * They can restart. Only recently used apps and always-allowed system
     * apps are protected.
     */
    fun trimBackground(context: Context, recentPackages: Set<String>): Int {
        val manager = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
            ?: return 0
        val keep = HashSet<String>(recentPackages)
        keep.addAll(AppCatalog.alwaysAllowedPackages(context))
        val processes = try {
            manager.runningAppProcesses ?: emptyList()
        } catch (_: Throwable) {
            Diag.record(context, "trim_scan_failed")
            return 0
        }
        var trimmed = 0
        for (process in processes) {
            if (process.pid == Process.myPid()) {
                continue
            }
            if (process.importance < ActivityManager.RunningAppProcessInfo.IMPORTANCE_CACHED) {
                continue
            }
            val packageName = process.processName.substringBefore(':')
            if (packageName.isBlank() || keep.contains(packageName)) {
                continue
            }
            try {
                manager.killBackgroundProcesses(packageName)
                trimmed++
            } catch (_: Throwable) {
                // Some packages are protected; ignore and keep going.
            }
        }
        Store.addTrimmed(context, trimmed)
        return trimmed
    }

    /**
     * If the app was force-killed mid-session, the screen could be left dim.
     * Called at startup, outside a session, to put the phone back.
     */
    fun recoverIfNeeded(context: Context) {
        if (!Store.isActive(context) && Store.snapshot(context) != null) {
            restore(context)
            Diag.record(context, "settings_recovered")
        }
    }
}
