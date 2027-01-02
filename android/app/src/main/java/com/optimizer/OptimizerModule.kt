package com.optimizer

import android.Manifest
import android.app.Activity
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.optimizer.ads.SessionAd
import com.optimizer.blocker.AppCatalog
import com.optimizer.blocker.BlockerService
import com.optimizer.blocker.StrictModePolicy
import com.optimizer.license.LicenseManager
import com.optimizer.license.LicenseState
import com.optimizer.power.AutoStartController
import com.optimizer.power.AutoStartPolicy
import com.optimizer.power.BatteryReader
import com.optimizer.power.PolicyDecision
import com.optimizer.power.PowerController
import com.optimizer.power.PowerLevel
import com.optimizer.power.PowerPolicy
import com.optimizer.power.PowerService
import com.optimizer.power.UsagePolicy

class OptimizerModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    init {
        try {
            EventBus.attach { event ->
                try {
                    reactContext.runOnNativeModulesQueueThread {
                        try {
                            reactContext
                                .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                                .emit(event, Arguments.createMap())
                        } catch (_: Throwable) {
                            // JS context is gone; the next mount reads fresh status.
                        }
                    }
                } catch (_: Throwable) {
                    // Queue unavailable during teardown/startup.
                }
            }
        } catch (_: Throwable) {
            // Event wiring must never crash module init.
        }
        // Never block/crash module creation on recovery or watcher work.
        try {
            Thread {
                try {
                    PowerController.recoverIfNeeded(reactContext)
                } catch (_: Throwable) {
                    Diag.record(reactContext, "recover_failed")
                }
                try {
                    AutoStartController.sync(reactContext)
                } catch (_: Throwable) {
                    Diag.record(reactContext, "watcher_sync_failed")
                }
            }.start()
        } catch (_: Throwable) {
            Diag.record(reactContext, "recover_failed")
        }
    }

    override fun getName(): String = "Optimizer"

    override fun invalidate() {
        EventBus.detach()
        super.invalidate()
    }

    @ReactMethod
    fun addListener(eventName: String) {
        // Required by NativeEventEmitter. No per-listener state needed.
    }

    @ReactMethod
    fun removeListeners(count: Int) {
        // Required by NativeEventEmitter.
    }

    @ReactMethod
    fun getStatus(promise: Promise) {
        try {
            // The app is in the foreground here, so this is a safe moment to
            // make sure the 30% watcher is alive if it is allowed to run.
            try {
                AutoStartController.sync(reactContext)
            } catch (_: Throwable) {
                // Never let watcher startup break status reads.
            }
            promise.resolve(statusMap())
        } catch (t: Throwable) {
            Diag.record(reactContext, "status_failed")
            promise.reject("status_failed", t.message, t)
        }
    }

    @ReactMethod
    fun startSession(targetMinutes: Double, promise: Promise) {
        try {
            if (Store.isActive(reactContext)) {
                AutoStartController.sync(reactContext)
                promise.resolve(statusMap())
                return
            }
            Store.setWatcherPaused(reactContext, false)
            if (!LicenseManager.isUnlocked(reactContext)) {
                Diag.record(reactContext, "session_start_locked")
                promise.reject(
                    "locked",
                    LicenseManager.state(reactContext).message,
                )
                return
            }
            // Safe mode is the default and needs no accessibility service;
            // strict app blocking is optional.

            val reading = readBattery()
            if (reading == null) {
                Diag.record(reactContext, "battery_read_failed")
                promise.reject(
                    "battery_unavailable",
                    "Could not read the battery level. Try again.",
                )
                return
            }
            val (level, charging) = reading
            val snapshot = PowerController.snapshot(reactContext)
            if (snapshot != null) {
                Store.saveSnapshot(reactContext, snapshot)
            } else {
                Diag.record(reactContext, "write_settings_missing")
            }
            Store.startSession(
                reactContext,
                startLevel = level,
                targetMinutes = targetMinutes.toInt(),
                autoStarted = false,
                charging = charging,
            )
            Store.setAutoSuppressed(reactContext, false)
            Store.clearSamples(reactContext)
            Store.addSample(reactContext, level, charging)
            PowerService.start(reactContext)
            Diag.record(reactContext, "session_started")
            broadcastBlockerState()
            emit("optimizerStatus")
            promise.resolve(statusMap())
        } catch (t: Throwable) {
            // Do not leave half a session behind if the service could not start.
            Store.endSession(reactContext)
            PowerController.restore(reactContext)
            Diag.record(reactContext, "session_start_failed")
            promise.reject("session_start_failed", t.message, t)
        }
    }

    @ReactMethod
    fun endSession(promise: Promise) {
        try {
            if (!Store.isActive(reactContext)) {
                promise.resolve(statusMap())
                return
            }
            val reading = readBattery()
            val level = reading?.first
            if (reading != null) {
                Store.addSample(reactContext, reading.first, reading.second)
                Store.noteBatteryForSession(reactContext, reading.second)
            }
            // Ending at or below 30% must not immediately restart Power Mode.
            // Auto-start re-arms once the battery charges above 30%.
            Store.setAutoSuppressed(
                reactContext,
                level == null || level <= AutoStartPolicy.LEVEL,
            )
            Store.endSession(reactContext)
            PowerController.restore(reactContext)
            AutoStartController.sync(reactContext)
            // Refresh the foreground notification now instead of waiting up
            // to a minute for the next battery tick.
            if (PowerService.isRunning && AutoStartController.shouldRun(reactContext)) {
                PowerService.refresh(reactContext)
            }
            Diag.record(reactContext, "session_ended")
            broadcastBlockerState()
            emit("optimizerStatus")
            promise.resolve(statusMap())
        } catch (t: Throwable) {
            Diag.record(reactContext, "session_end_failed")
            promise.reject("session_end_failed", t.message, t)
        }
    }

    @ReactMethod
    fun getLicenseState(promise: Promise) {
        try {
            promise.resolve(licenseMap(LicenseManager.state(reactContext)))
        } catch (t: Throwable) {
            Diag.record(reactContext, "license_state_failed")
            promise.reject("license_state_failed", t.message, t)
        }
    }

    @ReactMethod
    fun syncLicense(promise: Promise) {
        try {
            LicenseManager.sync(reactContext) { state ->
                try {
                    AutoStartController.sync(reactContext)
                } catch (_: Throwable) {
                    // The next foreground status refresh retries.
                }
                promise.resolve(licenseMap(state))
            }
        } catch (t: Throwable) {
            promise.reject("license_sync_failed", t.message, t)
        }
    }

    @ReactMethod
    fun beginPurchase(promise: Promise) {
        try {
            LicenseManager.purchase(reactContext, reactContext.currentActivity) { state ->
                try {
                    try {
                        AutoStartController.sync(reactContext)
                    } catch (_: Throwable) {
                        // The next foreground status refresh retries.
                    }
                    Diag.record(reactContext, "purchase_attempt")
                    promise.resolve(licenseMap(state))
                } catch (t: Throwable) {
                    Diag.record(reactContext, "purchase_failed")
                    promise.reject("purchase_failed", t.message, t)
                }
            }
        } catch (t: Throwable) {
            Diag.record(reactContext, "purchase_failed")
            promise.reject("purchase_failed", t.message, t)
        }
    }

    @ReactMethod
    fun restorePurchase(promise: Promise) {
        try {
            LicenseManager.restore(reactContext) { state ->
                try {
                    try {
                        AutoStartController.sync(reactContext)
                    } catch (_: Throwable) {
                        // The next foreground status refresh retries.
                    }
                    Diag.record(reactContext, "restore_attempt")
                    promise.resolve(licenseMap(state))
                } catch (t: Throwable) {
                    Diag.record(reactContext, "restore_failed")
                    promise.reject("restore_failed", t.message, t)
                }
            }
        } catch (t: Throwable) {
            Diag.record(reactContext, "restore_failed")
            promise.reject("restore_failed", t.message, t)
        }
    }

    @ReactMethod
    fun getDiagnostics(promise: Promise) {
        try {
            val array = Arguments.createArray()
            for (entry in Diag.entries(reactContext)) {
                array.pushMap(
                    Arguments.createMap().apply {
                        putString("id", entry.id)
                        putDouble("at", entry.at.toDouble())
                        putString("event", entry.event)
                        putInt("count", entry.count)
                    },
                )
            }
            promise.resolve(array)
        } catch (t: Throwable) {
            promise.reject("diag_read_failed", t.message, t)
        }
    }

    @ReactMethod
    fun clearDiagnostics(promise: Promise) {
        try {
            Diag.clear(reactContext)
            promise.resolve(Arguments.createMap().apply { putBoolean("ok", true) })
        } catch (t: Throwable) {
            promise.reject("diag_clear_failed", t.message, t)
        }
    }

    @ReactMethod
    fun getBatterySamples(promise: Promise) {
        try {
            val array = Arguments.createArray()
            for (sample in Store.samples(reactContext)) {
                array.pushMap(
                    Arguments.createMap().apply {
                        putString("id", sample.id)
                        putDouble("at", sample.at.toDouble())
                        putInt("level", sample.level)
                        putBoolean("charging", sample.charging)
                    },
                )
            }
            promise.resolve(array)
        } catch (t: Throwable) {
            promise.reject("samples_failed", t.message, t)
        }
    }

    @ReactMethod
    fun clearBatterySamples(promise: Promise) {
        try {
            Store.clearSamples(reactContext)
            promise.resolve(Arguments.createMap().apply { putBoolean("ok", true) })
        } catch (t: Throwable) {
            promise.reject("samples_clear_failed", t.message, t)
        }
    }

    @ReactMethod
    fun logEvent(event: String, count: Double, promise: Promise) {
        try {
            Diag.record(reactContext, event, count.toInt())
            promise.resolve(Arguments.createMap().apply { putBoolean("ok", true) })
        } catch (t: Throwable) {
            promise.reject("log_failed", t.message, t)
        }
    }

    @ReactMethod
    fun getDeviceInfo(promise: Promise) {
        try {
            promise.resolve(
                Arguments.createMap().apply {
                    putString("brand", Build.MANUFACTURER ?: "unknown")
                    putString("model", Build.MODEL ?: "unknown")
                    putString("osVersion", Build.VERSION.RELEASE ?: "unknown")
                    putInt("apiLevel", Build.VERSION.SDK_INT)
                },
            )
        } catch (t: Throwable) {
            promise.reject("device_info_failed", t.message, t)
        }
    }

    @ReactMethod
    fun restartWatcher(promise: Promise) {
        try {
            Diag.record(reactContext, "watcher_restart_requested")
            Store.setWatcherPaused(reactContext, false)
            if (AutoStartController.shouldRun(reactContext)) {
                PowerService.restart(reactContext)
            } else {
                AutoStartController.sync(reactContext)
            }
            promise.resolve(statusMap())
        } catch (t: Throwable) {
            Diag.record(reactContext, "watcher_restart_failed")
            promise.reject("watcher_restart_failed", t.message, t)
        }
    }

    /** Turns optional strict app blocking on or off (safe mode is default). */
    @ReactMethod
    fun setStrictMode(enabled: Boolean, promise: Promise) {
        try {
            Store.setStrictModeEnabled(reactContext, enabled)
            Diag.record(
                reactContext,
                if (enabled) "strict_mode_enabled" else "strict_mode_disabled",
            )
            broadcastBlockerState()
            EventBus.emit("optimizerStatus")
            promise.resolve(statusMap())
        } catch (t: Throwable) {
            Diag.record(reactContext, "strict_mode_failed")
            promise.reject("strict_mode_failed", t.message, t)
        }
    }

    /** Pause unused-app prompts for a number of minutes; 0 resumes now. */
    @ReactMethod
    fun pauseBlocker(minutes: Double, promise: Promise) {
        try {
            val safeMinutes = minutes.toInt().coerceIn(0, StrictModePolicy.MAX_PAUSE_MINUTES)
            val until = StrictModePolicy.pauseUntil(
                now = System.currentTimeMillis(),
                minutes = safeMinutes,
            )
            Store.setBlockerPausedUntil(reactContext, until)
            Diag.record(
                reactContext,
                if (until > 0L) "blocker_paused_manual" else "blocker_resumed_manual",
            )
            broadcastBlockerState()
            EventBus.emit("optimizerStatus")
            promise.resolve(statusMap())
        } catch (t: Throwable) {
            Diag.record(reactContext, "blocker_control_failed")
            promise.reject("blocker_control_failed", t.message, t)
        }
    }

    /**
     * Deletes all data this app stores. Stops the watcher, restores the
     * user's display settings first, then wipes state, diagnostics and
     * crash records. The purchase entitlement is kept (proof of payment).
     * JS clears AsyncStorage (usage-independent queue/auth keys) too.
     */
    @ReactMethod
    fun deleteMyData(promise: Promise) {
        try {
            // Keep the watcher off even though the licence and accessibility
            // permission survive; the user re-arms it by starting a session
            // or tapping Restart watcher. Strict mode is wiped back to the
            // safe default.
            Store.setWatcherPaused(reactContext, true)
            try {
                PowerService.stop(reactContext)
            } catch (_: Throwable) {
                Diag.record(reactContext, "delete_stop_failed")
            }
            try {
                PowerController.restore(reactContext)
            } catch (_: Throwable) {
                Diag.record(reactContext, "delete_restore_failed")
            }
            Store.wipeAll(reactContext)
            Store.setWatcherPaused(reactContext, true)
            Diag.clear(reactContext)
            Diag.clearCrashes(reactContext)
            broadcastBlockerState()
            EventBus.emit("optimizerStatus")
            promise.resolve(
                Arguments.createMap().apply { putBoolean("ok", true) },
            )
        } catch (t: Throwable) {
            promise.reject("delete_failed", t.message, t)
        }
    }

    @ReactMethod
    fun getCrashes(promise: Promise) {
        try {
            val array = Arguments.createArray()
            for (crash in Diag.crashes(reactContext)) {
                array.pushMap(
                    Arguments.createMap().apply {
                        putString("id", crash.id)
                        putDouble("at", crash.at.toDouble())
                        putString("kind", crash.kind)
                        putString("message", crash.message)
                        putString("stack", crash.stack)
                    },
                )
            }
            promise.resolve(array)
        } catch (t: Throwable) {
            promise.reject("crash_read_failed", t.message, t)
        }
    }

    @ReactMethod
    fun clearCrashes(promise: Promise) {
        try {
            Diag.clearCrashes(reactContext)
            promise.resolve(
                Arguments.createMap().apply { putBoolean("ok", true) },
            )
        } catch (t: Throwable) {
            promise.reject("crash_clear_failed", t.message, t)
        }
    }

    @ReactMethod
    fun setCrashReportsOptIn(enabled: Boolean, promise: Promise) {
        try {
            Store.setCrashReportsOptIn(reactContext, enabled)
            if (enabled) {
                // Include previously stored crashes (class-name events only).
                for (crash in Diag.crashes(reactContext)) {
                    val kind = crash.kind.lowercase()
                    if (kind.isNotEmpty()) {
                        Diag.record(reactContext, "crash:$kind")
                    }
                }
            }
            Diag.record(
                reactContext,
                if (enabled) "crash_reports_opted_in" else "crash_reports_opted_out",
            )
            promise.resolve(
                Arguments.createMap().apply {
                    putBoolean("ok", true)
                    putBoolean("enabled", Store.crashReportsOptIn(reactContext))
                },
            )
        } catch (t: Throwable) {
            promise.reject("crash_opt_in_failed", t.message, t)
        }
    }

    /** The session summary opened: load the ad that may follow it. */
    @ReactMethod
    fun prepareSessionAd() = withActivity(SessionAd::prepare)

    /** The user closed the session summary. */
    @ReactMethod
    fun showSessionAd() = withActivity(SessionAd::show)

    private fun withActivity(action: (Activity) -> Unit) {
        val activity = reactContext.currentActivity ?: return
        activity.runOnUiThread {
            try {
                if (!activity.isFinishing && !activity.isDestroyed) {
                    action(activity)
                }
            } catch (_: Throwable) {
                // An ad must never break the app.
                Diag.record(reactContext, "ad_show_failed")
            }
        }
    }

    @ReactMethod
    fun openAccessibilitySettings(promise: Promise) {
        val launched = launch(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
        promise.resolve(Arguments.createMap().apply { putBoolean("ok", launched) })
    }

    @ReactMethod
    fun openWriteSettings(promise: Promise) {
        val intent = Intent(
            Settings.ACTION_MANAGE_WRITE_SETTINGS,
            Uri.parse("package:${reactContext.packageName}"),
        )
        val launched = launch(intent) || launch(Intent(Settings.ACTION_SETTINGS))
        promise.resolve(Arguments.createMap().apply { putBoolean("ok", launched) })
    }

    @ReactMethod
    fun openBatteryOptimizationSettings(promise: Promise) {
        val direct = Intent(
            Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
            Uri.parse("package:${reactContext.packageName}"),
        )
        val launched = launch(direct) ||
            launch(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
        promise.resolve(Arguments.createMap().apply { putBoolean("ok", launched) })
    }

    /**
     * Android only allows the system UI to toggle Battery Saver for normal
     * apps, so this opens the system screen instead of pretending to switch
     * it silently.
     */
    @ReactMethod
    fun openBatterySaverSettings(promise: Promise) {
        val launched = launch(Intent(Settings.ACTION_BATTERY_SAVER_SETTINGS)) ||
            launch(Intent(Settings.ACTION_SETTINGS))
        promise.resolve(Arguments.createMap().apply { putBoolean("ok", launched) })
    }

    @ReactMethod
    fun openAppInfo(promise: Promise) {
        val intent = Intent(
            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.parse("package:${reactContext.packageName}"),
        )
        val launched = launch(intent) || launch(Intent(Settings.ACTION_SETTINGS))
        promise.resolve(Arguments.createMap().apply { putBoolean("ok", launched) })
    }

    @ReactMethod
    fun openNotificationSettings(promise: Promise) {
        val direct = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
            putExtra(Settings.EXTRA_APP_PACKAGE, reactContext.packageName)
        }
        val fallback = Intent(
            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.parse("package:${reactContext.packageName}"),
        )
        val launched = launch(direct) || launch(fallback) ||
            launch(Intent(Settings.ACTION_SETTINGS))
        promise.resolve(Arguments.createMap().apply { putBoolean("ok", launched) })
    }

    @ReactMethod
    fun requestNotificationPermission(promise: Promise) {
        try {
            val enabled = notificationsEnabled()
            if (Build.VERSION.SDK_INT >= 33 && !enabled) {
                val activity = reactContext.currentActivity
                if (activity != null) {
                    activity.runOnUiThread {
                        activity.requestPermissions(
                            arrayOf(Manifest.permission.POST_NOTIFICATIONS),
                            REQUEST_NOTIFICATIONS,
                        )
                    }
                } else {
                    launch(
                        Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                            putExtra(Settings.EXTRA_APP_PACKAGE, reactContext.packageName)
                        },
                    )
                }
            }
            promise.resolve(Arguments.createMap().apply { putBoolean("ok", true) })
        } catch (t: Throwable) {
            promise.reject("notification_request_failed", t.message, t)
        }
    }

    @ReactMethod
    fun refreshNotificationsSetting(promise: Promise) {
        try {
            promise.resolve(
                Arguments.createMap().apply { putBoolean("ok", notificationsEnabled()) },
            )
        } catch (t: Throwable) {
            promise.reject("notification_state_failed", t.message, t)
        }
    }

    private fun licenseMap(state: LicenseState): WritableMap {
        return Arguments.createMap().apply {
            putBoolean("unlocked", state.unlocked)
            putBoolean("entitlementValid", state.entitlementValid)
            putBoolean("debugBypass", state.debugBypass)
            putString("provider", state.provider)
            putBoolean("providerConnected", state.providerConnected)
            if (state.priceLabel != null) {
                putString("priceLabel", state.priceLabel)
            } else {
                putNull("priceLabel")
            }
            putString("message", state.message)
            putBoolean("paymentsOpen", state.paymentsOpen)
            putBoolean("trialActive", state.trialActive)
            putBoolean("trialExpired", state.trialExpired)
            putInt("trialDaysLeft", state.trialDaysLeft)
            putDouble("trialStartedAt", state.trialStartedAt.toDouble())
            putDouble("trialEndsAt", state.trialEndsAt.toDouble())
        }
    }

    private fun statusMap(): WritableMap {
        val reading = readBattery()
        val level = reading?.first ?: 0
        val charging = reading?.second ?: false
        val session = Store.session(reactContext)
        val elapsed = if (session != null) {
            Store.noteBatteryForSession(reactContext, charging)
        } else {
            0
        }
        val target = session?.targetMinutes ?: PowerPolicy.TARGET_MINUTES
        val remaining = (target - elapsed).coerceAtLeast(0)
        val decision: PolicyDecision = if (session != null) {
            PowerPolicy.decide(
                com.optimizer.power.PolicyInput(
                    batteryLevel = level,
                    startLevel = session.startLevel,
                    elapsedMinutes = elapsed,
                    targetMinutes = target,
                    charging = charging,
                ),
            )
        } else {
            PolicyDecision(
                level = PowerLevel.FULL,
                brightness = PowerPolicy.MAX_BRIGHTNESS,
                screenTimeoutMs = 60_000,
                trimBackground = false,
                reason = "Power Mode is off",
            )
        }

        val applied = if (session != null) {
            PowerController.currentSettings(reactContext)
        } else {
            null
        }
        val accessibilityOn = AppCatalog.isAccessibilityEnabled(reactContext)
        val strictModeEnabled = Store.isStrictModeEnabled(reactContext)
        val pausedUntil = Store.blockerPausedUntil(reactContext)
        val now = System.currentTimeMillis()

        val map = Arguments.createMap()
        map.putBoolean("active", session != null)
        if (session != null) {
            map.putDouble("startedAt", session.startedAt.toDouble())
            map.putInt("startLevel", session.startLevel)
        } else {
            map.putNull("startedAt")
            map.putNull("startLevel")
        }
        map.putInt("targetMinutes", target)
        map.putInt("elapsedMinutes", elapsed)
        map.putInt("remainingMinutes", remaining)
        map.putBoolean(
            "chargedDuringSession",
            session != null && Store.chargedDuringSession(reactContext),
        )
        map.putInt("batteryLevel", level)
        map.putBoolean("charging", charging)
        map.putBoolean("autoStarted", session?.autoStarted ?: false)
        map.putInt("recentAppCount", Store.recentPackages(reactContext).size)
        map.putInt("recentWindowMinutes", UsagePolicy.WINDOW_MINUTES)
        map.putInt("autoStartLevel", AutoStartPolicy.LEVEL)
        map.putBoolean("autoStartSuppressed", Store.isAutoSuppressed(reactContext))
        map.putBoolean("crashReportsOptIn", Store.crashReportsOptIn(reactContext))
        map.putDouble("watcherLastTick", Store.watcherLastTick(reactContext).toDouble())
        map.putBoolean("watcherRunning", PowerService.isRunning)
        map.putBoolean("watcherPaused", Store.isWatcherPaused(reactContext))
        map.putBoolean("strictModeEnabled", strictModeEnabled)
        map.putBoolean("strictBlockingActive", strictModeEnabled && accessibilityOn)
        map.putBoolean("blockerPaused", StrictModePolicy.isPaused(pausedUntil, now))
        map.putDouble("blockerPausedUntil", pausedUntil.toDouble())
        map.putBoolean("batterySaverOn", batterySaverOn())
        map.putInt("blockedCount", Store.blockedCount(reactContext))
        map.putInt("trimmedCount", Store.trimmedCount(reactContext))
        map.putMap(
            "policy",
            Arguments.createMap().apply {
                putString("level", decision.level.name.lowercase())
                // The active screen shows the values actually on the phone,
                // not unreachable policy targets clamped by the original setup.
                putInt("brightness", applied?.brightness ?: decision.brightness)
                putInt("screenTimeoutMs", applied?.timeout ?: decision.screenTimeoutMs)
                putBoolean("trimBackground", decision.trimBackground)
                putString("reason", decision.reason)
            },
        )
        map.putMap(
            "permissions",
            Arguments.createMap().apply {
                putBoolean("accessibility", accessibilityOn)
                putBoolean("writeSettings", PowerController.canWrite(reactContext))
                putBoolean("batteryOptimizationIgnored", batteryOptimizationIgnored())
                putBoolean("notifications", notificationsEnabled())
            },
        )
        return map
    }

    private fun batterySaverOn(): Boolean {
        return try {
            val manager = reactContext.getSystemService(Context.POWER_SERVICE) as? PowerManager
            manager?.isPowerSaveMode ?: false
        } catch (_: Throwable) {
            false
        }
    }

    private fun broadcastBlockerState() {
        try {
            reactContext.sendBroadcast(
                Intent(BlockerService.ACTION_BLOCKER_STATE_CHANGED)
                    .setPackage(reactContext.packageName),
            )
        } catch (_: Throwable) {
            // Best-effort: the next status read still reflects the new state.
        }
    }

    private fun readBattery(): Pair<Int, Boolean>? = BatteryReader.read(reactContext)

    private fun batteryOptimizationIgnored(): Boolean {
        return try {
            val manager = reactContext.getSystemService(Context.POWER_SERVICE)
                as? PowerManager ?: return false
            manager.isIgnoringBatteryOptimizations(reactContext.packageName)
        } catch (_: Throwable) {
            false
        }
    }

    private fun notificationsEnabled(): Boolean {
        return try {
            val manager = reactContext.getSystemService(Context.NOTIFICATION_SERVICE)
                as? NotificationManager ?: return false
            manager.areNotificationsEnabled()
        } catch (_: Throwable) {
            false
        }
    }

    private fun launch(intent: Intent): Boolean {
        return try {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            reactContext.startActivity(intent)
            true
        } catch (_: Throwable) {
            false
        }
    }

    private fun emit(event: String) {
        EventBus.emit(event)
    }

    companion object {
        const val REQUEST_NOTIFICATIONS = 7710
    }
}
