package com.optimizer

import android.Manifest
import android.app.NotificationManager
import android.content.Intent
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.WritableArray
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.optimizer.blocker.AppCatalog
import com.optimizer.power.PolicyDecision
import com.optimizer.power.PowerController
import com.optimizer.power.PowerLevel
import com.optimizer.power.PowerPolicy
import com.optimizer.power.PowerService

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
        // Never block/crash module creation on recovery work.
        try {
            Thread {
                try {
                    PowerController.recoverIfNeeded(reactContext)
                } catch (_: Throwable) {
                    Diag.record(reactContext, "recover_failed")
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
            promise.resolve(statusMap())
        } catch (t: Throwable) {
            Diag.record(reactContext, "status_failed")
            promise.reject("status_failed", t.message, t)
        }
    }

    @ReactMethod
    fun listInstalledApps(promise: Promise) {
        Thread {
            try {
                val apps = AppCatalog.launchableApps(reactContext)
                val array = Arguments.createArray()
                for (app in apps) {
                    array.pushMap(
                        Arguments.createMap().apply {
                            putString("packageName", app.packageName)
                            putString("label", app.label)
                            if (app.icon != null) {
                                putString("icon", app.icon)
                            } else {
                                putNull("icon")
                            }
                        },
                    )
                }
                promise.resolve(array)
            } catch (t: Throwable) {
                Diag.record(reactContext, "list_apps_failed")
                promise.reject("list_apps_failed", t.message, t)
            }
        }.start()
    }

    @ReactMethod
    fun setWhitelist(packages: ReadableArray, promise: Promise) {
        try {
            val list = ArrayList<String>(packages.size())
            for (index in 0 until packages.size()) {
                packages.getString(index)?.let { list.add(it) }
            }
            Store.setWhitelist(reactContext, list)
            val count = Store.whitelist(reactContext).size
            Diag.record(reactContext, "whitelist_set", count)
            promise.resolve(Arguments.createMap().apply { putInt("count", count) })
        } catch (t: Throwable) {
            Diag.record(reactContext, "whitelist_failed")
            promise.reject("whitelist_failed", t.message, t)
        }
    }

    @ReactMethod
    fun startSession(targetMinutes: Double, promise: Promise) {
        try {
            if (Store.isActive(reactContext)) {
                PowerService.start(reactContext)
                promise.resolve(statusMap())
                return
            }
            if (!AppCatalog.isAccessibilityEnabled(reactContext)) {
                promise.reject("blocker_off", "Turn on the Optimizer blocker first")
                return
            }
            if (Store.whitelist(reactContext).isEmpty()) {
                promise.reject("no_apps", "Pick at least one app first")
                return
            }

            val (level, charging) = readBattery()
            val snapshot = PowerController.snapshot(reactContext)
            if (snapshot != null) {
                Store.saveSnapshot(reactContext, snapshot)
            } else {
                Diag.record(reactContext, "write_settings_missing")
            }
            Store.startSession(reactContext, level, targetMinutes.toInt())
            Store.clearSamples(reactContext)
            Store.addSample(reactContext, level, charging)
            PowerService.start(reactContext)
            Diag.record(reactContext, "session_started")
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
            val (level, _) = readBattery()
            Store.addSample(reactContext, level, false)
            Store.endSession(reactContext)
            PowerController.restore(reactContext)
            PowerService.stop(reactContext)
            Diag.record(reactContext, "session_ended")
            emit("optimizerStatus")
            promise.resolve(statusMap())
        } catch (t: Throwable) {
            Diag.record(reactContext, "session_end_failed")
            promise.reject("session_end_failed", t.message, t)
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
                val activity = currentActivity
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

    private fun statusMap(): WritableMap {
        val (level, charging) = readBattery()
        val session = Store.session(reactContext)
        val elapsed = if (session != null) {
            ((System.currentTimeMillis() - session.startedAt) / 60_000L)
                .toInt()
                .coerceAtLeast(0)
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
        map.putInt("batteryLevel", level)
        map.putBoolean("charging", charging)
        map.putInt("allowedAppCount", Store.whitelist(reactContext).size)
        map.putInt("blockedCount", Store.blockedCount(reactContext))
        map.putInt("trimmedCount", Store.trimmedCount(reactContext))
        map.putMap(
            "policy",
            Arguments.createMap().apply {
                putString("level", decision.level.name.lowercase())
                putInt("brightness", decision.brightness)
                putInt("screenTimeoutMs", decision.screenTimeoutMs)
                putBoolean("trimBackground", decision.trimBackground)
                putString("reason", decision.reason)
            },
        )
        map.putMap(
            "permissions",
            Arguments.createMap().apply {
                putBoolean("accessibility", AppCatalog.isAccessibilityEnabled(reactContext))
                putBoolean("writeSettings", PowerController.canWrite(reactContext))
                putBoolean("batteryOptimizationIgnored", batteryOptimizationIgnored())
                putBoolean("notifications", notificationsEnabled())
            },
        )
        return map
    }

    private fun readBattery(): Pair<Int, Boolean> {
        val manager = reactContext.getSystemService(android.content.Context.BATTERY_SERVICE)
            as? BatteryManager
        if (manager != null) {
            val capacity = manager.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
            if (capacity in 0..100) {
                return capacity to manager.isCharging
            }
        }
        return try {
            val intent = reactContext.registerReceiver(
                null,
                android.content.IntentFilter(Intent.ACTION_BATTERY_CHANGED),
            )
            val level = intent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
            val scale = intent?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
            val status = intent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
            val pct = if (level >= 0 && scale > 0) level * 100 / scale else 0
            val charging =
                status == BatteryManager.BATTERY_STATUS_CHARGING ||
                    status == BatteryManager.BATTERY_STATUS_FULL
            pct.coerceIn(0, 100) to charging
        } catch (_: Throwable) {
            0 to false
        }
    }

    private fun batteryOptimizationIgnored(): Boolean {
        return try {
            val manager = reactContext.getSystemService(android.content.Context.POWER_SERVICE)
                as? PowerManager ?: return false
            manager.isIgnoringBatteryOptimizations(reactContext.packageName)
        } catch (_: Throwable) {
            false
        }
    }

    private fun notificationsEnabled(): Boolean {
        return try {
            val manager = reactContext.getSystemService(android.content.Context.NOTIFICATION_SERVICE)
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
