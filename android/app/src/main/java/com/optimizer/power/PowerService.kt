package com.optimizer.power

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.graphics.drawable.Icon
import android.os.BatteryManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import com.optimizer.Diag
import com.optimizer.EventBus
import com.optimizer.MainActivity
import com.optimizer.R
import com.optimizer.SessionState
import com.optimizer.Store
import com.optimizer.blocker.AppCatalog
import com.optimizer.blocker.BlockerService
import com.optimizer.blocker.StrictModePolicy
import com.optimizer.license.LicenseManager
import java.io.File

/**
 * Always-on when licensed and not paused by Delete my data.
 *
 * Safe mode is the default and needs no accessibility service.
 * Idle: watches the battery and starts Power Mode at 30% (AutoStartPolicy).
 * Active: keeps the power-control loop alive while the user is in another app.
 * The foreground notification is required by Android and shows counts/levels
 * only, never app names.
 */
class PowerService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private var receiverRegistered = false

    // Test-only unplugged drain logger (standaloneTest build only; disabled in
    // debug and release by R.bool.license_test_bypass=false). It can log both
    // Run A (Power Mode off, no session) and Run B (Power Mode on) with the
    // same wake lock, CSV columns and timing. Armed by drain_arm in external
    // files; optional second token in the file sets duration seconds.
    private data class DrainArm(
        val label: String,
        val durationSec: Long,
        val key: String,
    )

    private var drainTestEnabled = false
    private var drainLoopRunning = false
    private var drainStartedAtSec = 0L
    private var drainFinished = false
    private var drainToken = ""
    private var drainLabel = ""
    private var drainDurationSec = DEFAULT_DRAIN_SECONDS
    private var drainFile: File? = null
    private var drainWakeLock: PowerManager.WakeLock? = null

    private val drainRunnable = object : Runnable {
        override fun run() {
            var keep = false
            try {
                if (prepareDrainState()) {
                    drainLogTick()
                }
                keep = drainTestEnabled && !drainFinished && drainArmed()
            } catch (_: Throwable) {
                Diag.record(this@PowerService, "drain_log_failed")
                keep = try {
                    drainTestEnabled && !drainFinished && drainArmed()
                } catch (_: Throwable) {
                    false
                }
            }
            if (keep) {
                try {
                    handler.postDelayed(this, DRAIN_INTERVAL_MS)
                } catch (_: Throwable) {
                    drainLoopRunning = false
                }
            } else {
                drainLoopRunning = false
                releaseDrainWakeLock()
            }
        }
    }

    private val batteryReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            val action = intent?.action
            if (action == BlockerService.ACTION_BLOCKER_STATE_CHANGED) {
                handler.removeCallbacks(tick)
                handler.post(tick)
                return
            }
            if (action != Intent.ACTION_BATTERY_CHANGED) {
                return
            }
            handler.removeCallbacks(tick)
            handler.post(tick)
            if (drainTestEnabled) {
                // React to unplug promptly so the logger takes its screen wake
                // lock before the user's timeout can turn the display off.
                handler.post {
                    try {
                        ensureDrainLoop()
                        if (drainLoopRunning && drainStartedAtSec == 0L) {
                            handler.removeCallbacks(drainRunnable)
                            handler.post(drainRunnable)
                        }
                    } catch (_: Throwable) {
                        Diag.record(this@PowerService, "drain_log_failed")
                    }
                }
            }
        }
    }

    private val tick = object : Runnable {
        override fun run() {
            try {
                doTick()
            } catch (_: Throwable) {
                Diag.record(this@PowerService, "watcher_tick_failed")
            } finally {
                val keepRunning = try {
                    AutoStartController.shouldRun(this@PowerService)
                } catch (_: Throwable) {
                    Diag.record(this@PowerService, "watcher_check_failed")
                    false
                }
                if (keepRunning) {
                    try {
                        handler.postDelayed(this, 60_000L)
                    } catch (_: Throwable) {
                        Diag.record(this@PowerService, "watcher_tick_failed")
                    }
                }
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        drainTestEnabled = try {
            resources.getBoolean(R.bool.license_test_bypass)
        } catch (_: Throwable) {
            false
        }
        if (drainTestEnabled) {
            try {
                (getExternalFilesDir(null) ?: filesDir).mkdirs()
            } catch (_: Throwable) {
            }
        }
        try {
            createChannel()
            startForegroundCompat(
                buildNotification(0, "QuickRecharge", "Starting automatic protection"),
            )
            isRunning = true
        } catch (_: Throwable) {
            isRunning = false
            Diag.record(this, "watcher_create_failed")
            try {
                stopSelf()
            } catch (_: Throwable) {
            }
            return
        }
        try {
            val filter = IntentFilter(Intent.ACTION_BATTERY_CHANGED)
            filter.addAction(BlockerService.ACTION_BLOCKER_STATE_CHANGED)
            if (Build.VERSION.SDK_INT >= 33) {
                // ACTION_BATTERY_CHANGED is a protected system broadcast, so
                // EXPORTED is safe and guarantees delivery on every OEM build.
                registerReceiver(batteryReceiver, filter, Context.RECEIVER_EXPORTED)
            } else {
                @Suppress("DEPRECATION")
                registerReceiver(batteryReceiver, filter)
            }
            receiverRegistered = true
        } catch (_: Throwable) {
            Diag.record(this, "battery_listener_failed")
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        return try {
            if (intent?.action == ACTION_END_SESSION) {
                endFromNotification()
                return START_STICKY
            }
            if (intent?.action == ACTION_PAUSE_BLOCKER) {
                handleBlockerAction(pause = true)
                return START_STICKY
            }
            if (intent?.action == ACTION_RESUME_BLOCKER) {
                handleBlockerAction(pause = false)
                return START_STICKY
            }
            if (!AutoStartController.shouldRun(this)) {
                stopSelf()
                return START_NOT_STICKY
            }
            val reading = readBattery()
            if (!Store.isActive(this)) {
                if (reading == null) {
                    startForegroundCompat(
                        buildNotification(0, "Auto-start watcher", "Waiting for a battery reading"),
                    )
                } else {
                    startForegroundCompat(
                        buildNotification(
                            reading.first,
                            autoTitle(reading.first, reading.second),
                            autoText(reading.first, reading.second),
                        ),
                    )
                }
            } else {
                val session = Store.session(this)
                if (session != null) {
                    val elapsed = reading?.let {
                        Store.noteBatteryForSession(this, it.second)
                    } ?: Store.elapsedMinutes(this)
                    val remaining = (session.targetMinutes - elapsed).coerceAtLeast(0)
                    startForegroundCompat(
                        buildNotification(
                            reading?.first ?: 0,
                            "Power Mode",
                            "${formatMinutes(remaining)} left • tap to open${pausedSuffix()}",
                            endAction = true,
                        ),
                    )
                }
            }
            ensureDrainLoop()
            handler.removeCallbacks(tick)
            handler.post(tick)
            START_STICKY
        } catch (_: Throwable) {
            Diag.record(this, "watcher_command_failed")
            START_NOT_STICKY
        }
    }

    override fun onDestroy() {
        isRunning = false
        try {
            handler.removeCallbacksAndMessages(null)
        } catch (_: Throwable) {
        }
        if (receiverRegistered) {
            try {
                unregisterReceiver(batteryReceiver)
            } catch (_: Throwable) {
                // Already unregistered during teardown.
            }
            receiverRegistered = false
        }
        releaseDrainWakeLock()
        // Never leave the phone dim after the service dies.
        try {
            PowerController.restore(this)
        } catch (_: Throwable) {
            Diag.record(this, "settings_restore_failed")
        }
        // If the watcher stops while a session is still marked active (for
        // example the 30-day trial expired, or the watcher was paused), do
        // not leave a phantom active session behind.
        try {
            if (Store.isActive(this)) {
                Store.endSession(this)
                val locked = try {
                    !LicenseManager.isUnlocked(this)
                } catch (_: Throwable) {
                    false
                }
                Diag.record(
                    this,
                    if (locked) "session_ended_license_locked" else "session_ended_watcher_stopped",
                )
            }
        } catch (_: Throwable) {
            Diag.record(this, "session_stop_failed")
        }
        EventBus.emit("optimizerStatus")
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun drainArmed(): Boolean {
        return try {
            val dir = getExternalFilesDir(null) ?: filesDir
            File(dir, "drain_arm").exists()
        } catch (_: Throwable) {
            false
        }
    }

    private fun readDrainArm(): DrainArm? {
        return try {
            val dir = getExternalFilesDir(null) ?: filesDir
            val file = File(dir, "drain_arm")
            if (!file.exists()) {
                return null
            }
            val text = file.readText().trim()
            val parts = text.split(Regex("\\s+")).filter { it.isNotEmpty() }
            val label = (parts.getOrNull(0) ?: "A")
                .uppercase()
                .replace(Regex("[^A-Z0-9_]"), "")
                .take(8)
                .ifEmpty { "A" }
            val duration = parts.getOrNull(1)?.toLongOrNull()
                ?.coerceIn(MIN_DRAIN_SECONDS, MAX_DRAIN_SECONDS)
                ?: DEFAULT_DRAIN_SECONDS
            val key = "$label:$duration:${file.lastModified()}:${file.length()}"
            DrainArm(label, duration, key)
        } catch (_: Throwable) {
            null
        }
    }

    private fun prepareDrainState(): Boolean {
        if (!drainTestEnabled) {
            return false
        }
        val arm = readDrainArm()
        if (arm == null) {
            if (drainStartedAtSec > 0L && !drainFinished) {
                finishDrain("disarmed")
            } else {
                drainLoopRunning = false
                releaseDrainWakeLock()
            }
            return false
        }
        if (drainToken != arm.key) {
            resetDrainRun(arm)
        }
        if (drainFinished) {
            releaseDrainWakeLock()
            return false
        }
        return true
    }

    private fun resetDrainRun(arm: DrainArm) {
        drainToken = arm.key
        drainLabel = arm.label
        drainDurationSec = arm.durationSec
        drainStartedAtSec = 0L
        drainFile = null
        drainFinished = false
        releaseDrainWakeLock()
        val dir = getExternalFilesDir(null) ?: filesDir
        val csv = File(dir, "drain_${arm.label}_sys.csv")
        val done = File(dir, "drain_${arm.label}_done")
        val meta = File(dir, "drain_${arm.label}_meta")
        val sameRun = try {
            meta.exists() && meta.readText().trim() == arm.key
        } catch (_: Throwable) {
            false
        }
        if (sameRun) {
            if (done.exists()) {
                drainFinished = true
                return
            }
            val first = firstDrainTimestamp(csv)
            if (first != null) {
                // Process/service restarted mid-run: keep the existing CSV and
                // continue the same clock instead of overwriting evidence.
                drainStartedAtSec = first
                drainFile = csv
                return
            }
        }
        try {
            done.delete()
            csv.delete()
            meta.writeText(arm.key)
        } catch (_: Throwable) {
            Diag.record(this, "drain_write_failed")
        }
    }

    private fun firstDrainTimestamp(file: File): Long? {
        return try {
            if (!file.exists()) {
                return null
            }
            var found: Long? = null
            val reader = file.bufferedReader()
            try {
                while (found == null) {
                    val line = reader.readLine() ?: break
                    val first = line.substringBefore(',').trim().toLongOrNull()
                    if (first != null && first > 1_000_000_000L) {
                        found = first
                    }
                }
            } finally {
                reader.close()
            }
            found
        } catch (_: Throwable) {
            null
        }
    }

    private fun ensureDrainLoop() {
        if (!drainTestEnabled) {
            return
        }
        if (!prepareDrainState()) {
            return
        }
        if (!drainLoopRunning) {
            drainLoopRunning = true
            try {
                handler.postDelayed(drainRunnable, DRAIN_INTERVAL_MS)
            } catch (_: Throwable) {
                drainLoopRunning = false
            }
        }
    }

    private fun drainLogTick() {
        if (!drainTestEnabled || drainFinished) {
            return
        }
        val reading = BatteryReader.read(this) ?: return
        val level = reading.first
        val charging = reading.second
        if (charging) {
            if (drainStartedAtSec > 0L && !drainFinished) {
                finishDrain("charging")
            }
            return
        }
        if (drainToken.isEmpty() || drainLabel.isEmpty()) {
            return
        }
        val now = System.currentTimeMillis() / 1000L
        val dir = getExternalFilesDir(null) ?: filesDir
        if (drainStartedAtSec == 0L) {
            val csv = File(dir, "drain_${drainLabel}_sys.csv")
            drainFile = csv
            try {
                csv.writeText(DRAIN_HEADER + "\n")
            } catch (_: Throwable) {
                Diag.record(this, "drain_write_failed")
            }
            File(dir, "drain_${drainLabel}_done").delete()
            drainStartedAtSec = now
            acquireDrainWakeLock()
        }
        if (drainWakeLock?.isHeld != true) {
            acquireDrainWakeLock()
        }
        appendDrainRow(now)
        val elapsed = now - drainStartedAtSec
        if (level <= DRAIN_STOP_LEVEL) {
            finishDrain("low_battery")
        } else if (elapsed >= drainDurationSec) {
            finishDrain("duration")
        }
    }

    private fun appendDrainRow(nowSec: Long) {
        val file = drainFile ?: return
        val intent = readStickyBattery()
        val bm = getSystemService(Context.BATTERY_SERVICE) as? BatteryManager
        val levelRaw = intent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = intent?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
        val level = if (levelRaw >= 0 && scale > 0) levelRaw * 100 / scale else 0
        val cap = try {
            bm?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)?.takeIf { it in 0..100 } ?: level
        } catch (_: Throwable) {
            level
        }
        val charge = try {
            bm?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CHARGE_COUNTER) ?: 0
        } catch (_: Throwable) {
            0
        }
        val current = try {
            bm?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CURRENT_NOW) ?: 0
        } catch (_: Throwable) {
            0
        }
        val voltage = (intent?.getIntExtra(BatteryManager.EXTRA_VOLTAGE, 0) ?: 0) * 1000
        val temp = intent?.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0) ?: 0
        val statusCode = intent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
        val plugged = intent?.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) ?: 0
        val chargingNow = BatteryCharging.isPluggedOrCharging(plugged, statusCode)
        val status = when (statusCode) {
            BatteryManager.BATTERY_STATUS_CHARGING -> "Charging"
            BatteryManager.BATTERY_STATUS_DISCHARGING -> "Discharging"
            BatteryManager.BATTERY_STATUS_FULL -> "Full"
            BatteryManager.BATTERY_STATUS_NOT_CHARGING -> "Not charging"
            else -> "Unknown"
        }
        val brightness = try {
            Settings.System.getInt(contentResolver, Settings.System.SCREEN_BRIGHTNESS, 0)
        } catch (_: Throwable) {
            0
        }
        val brightnessMode = try {
            Settings.System.getInt(contentResolver, Settings.System.SCREEN_BRIGHTNESS_MODE, 0)
        } catch (_: Throwable) {
            0
        }
        val timeout = try {
            Settings.System.getInt(contentResolver, Settings.System.SCREEN_OFF_TIMEOUT, 0)
        } catch (_: Throwable) {
            0
        }
        val interactive = try {
            val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
            pm?.isInteractive ?: false
        } catch (_: Throwable) {
            false
        }
        val session = try {
            Store.session(this)
        } catch (_: Throwable) {
            null
        }
        val active = session != null
        val policy = if (session == null) {
            "off"
        } else {
            try {
                val elapsed = Store.elapsedMinutes(this)
                PowerPolicy.decide(
                    PolicyInput(
                        batteryLevel = cap,
                        startLevel = session.startLevel,
                        elapsedMinutes = elapsed,
                        targetMinutes = session.targetMinutes,
                        charging = chargingNow,
                    ),
                ).level.name.lowercase()
            } catch (_: Throwable) {
                "unknown"
            }
        }
        val recent = try {
            Store.recentPackages(this).size
        } catch (_: Throwable) {
            0
        }
        val line = "$nowSec,$cap,$charge,$current,$voltage,$temp,$status," +
            "$brightness,$brightnessMode,$timeout,$interactive,$policy,$active,$chargingNow,$recent\n"
        try {
            file.appendText(line)
        } catch (_: Throwable) {
            Diag.record(this, "drain_write_failed")
        }
    }

    private fun readStickyBattery(): Intent? {
        return try {
            val filter = IntentFilter(Intent.ACTION_BATTERY_CHANGED)
            if (Build.VERSION.SDK_INT >= 33) {
                registerReceiver(null, filter, Context.RECEIVER_NOT_EXPORTED)
            } else {
                @Suppress("DEPRECATION")
                registerReceiver(null, filter)
            }
        } catch (_: Throwable) {
            null
        }
    }

    private fun finishDrain(reason: String) {
        if (drainFinished) {
            return
        }
        drainFinished = true
        releaseDrainWakeLock()
        try {
            val dir = getExternalFilesDir(null) ?: filesDir
            val label = drainLabel.ifEmpty { "A" }
            File(dir, "drain_${label}_done").writeText("done $reason\n")
        } catch (_: Throwable) {
            Diag.record(this, "drain_write_failed")
        }
    }

    private fun acquireDrainWakeLock() {
        if (drainWakeLock?.isHeld == true) {
            return
        }
        try {
            val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
            @Suppress("DEPRECATION")
            val lock = pm.newWakeLock(
                PowerManager.SCREEN_BRIGHT_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP,
                "QuickRecharge:drainTest",
            )
            lock.setReferenceCounted(false)
            lock.acquire()
            drainWakeLock = lock
        } catch (_: Throwable) {
            Diag.record(this, "drain_wake_failed")
        }
    }

    private fun releaseDrainWakeLock() {
        try {
            drainWakeLock?.let { if (it.isHeld) it.release() }
        } catch (_: Throwable) {
        }
        drainWakeLock = null
    }

    private fun doTick() {
        if (!AutoStartController.shouldRun(this)) {
            stopSelf()
            return
        }
        Store.noteWatcherTick(this)
        try {
            ensureDrainLoop()
        } catch (_: Throwable) {
            Diag.record(this, "drain_log_failed")
        }
        val reading = readBattery()
        if (reading == null) {
            notify(
                buildNotification(
                    0,
                    "Auto-start watcher",
                    "Battery reading unavailable • trying again",
                ),
            )
            return
        }
        val (level, charging) = reading
        var session = Store.session(this)
        if (session == null) {
            PowerController.recoverIfNeeded(this)
            val auto = AutoStartPolicy.evaluate(
                AutoStartInput(
                    active = false,
                    batteryLevel = level,
                    charging = charging,
                    suppressed = Store.isAutoSuppressed(this),
                ),
            )
            if (auto.clearSuppression) {
                Store.setAutoSuppressed(this, false)
            }
            if (auto.startSession) {
                session = startAutoSession(level, charging)
            }
            if (session == null) {
                notify(
                    buildNotification(
                        level,
                        autoTitle(level, charging),
                        autoText(level, charging),
                    ),
                )
                return
            }
        }

        val active = session
        val elapsed = Store.noteBatteryForSession(this, charging)
        val input = PolicyInput(
            batteryLevel = level,
            startLevel = active.startLevel,
            elapsedMinutes = elapsed,
            targetMinutes = active.targetMinutes,
            charging = charging,
        )
        val decision = PowerPolicy.decide(input)
        Store.addSample(this, level, charging)

        val auto = AutoStartPolicy.evaluate(
            AutoStartInput(
                active = true,
                batteryLevel = level,
                charging = charging,
                suppressed = Store.isAutoSuppressed(this),
            ),
        )
        if (auto.clearSuppression) {
            Store.setAutoSuppressed(this, false)
        }

        if (charging) {
            // Controls pause while plugged in, and the user's settings return.
            PowerController.restore(this)
        } else {
            if (Store.snapshot(this) == null) {
                try {
                    PowerController.snapshot(this)?.let { Store.saveSnapshot(this, it) }
                } catch (_: Throwable) {
                    // Permission missing; trimming can still happen.
                }
            }
            PowerController.apply(this, decision)
            if (decision.trimBackground) {
                // v8: recent apps and system essentials stay; unused cached apps are trimmed.
                PowerController.trimBackground(this, Store.recentPackages(this))
            }
        }

        val remaining = (active.targetMinutes - elapsed).coerceAtLeast(0)
        notify(
            buildNotification(
                level,
                if (remaining <= 0) "Target reached" else "${formatMinutes(remaining)} left",
                "Battery $level% • ${decision.level.name}${pausedSuffix()} • tap to open",
                endAction = true,
            ),
        )
        EventBus.emit("optimizerStatus")
    }

    /** Pause or resume strict-mode prompts from the notification. */
    private fun handleBlockerAction(pause: Boolean) {
        try {
            if (!Store.isActive(this) ||
                !Store.isStrictModeEnabled(this) ||
                !AppCatalog.isAccessibilityEnabled(this)
            ) {
                return
            }
            if (pause) {
                Store.setBlockerPausedUntil(
                    this,
                    StrictModePolicy.pauseUntil(System.currentTimeMillis()),
                )
                Diag.record(this, "blocker_paused_notification")
            } else {
                Store.setBlockerPausedUntil(this, 0L)
                Diag.record(this, "blocker_resumed_notification")
            }
            broadcastBlockerState()
            refreshActiveNotification()
            EventBus.emit("optimizerStatus")
        } catch (_: Throwable) {
            Diag.record(this, "blocker_control_failed")
        }
    }

    private fun refreshActiveNotification() {
        val reading = readBattery() ?: return
        val session = Store.session(this) ?: return
        val elapsed = Store.noteBatteryForSession(this, reading.second)
        val remaining = (session.targetMinutes - elapsed).coerceAtLeast(0)
        notify(
            buildNotification(
                reading.first,
                "Power Mode",
                "${if (remaining <= 0) "Target reached" else "${formatMinutes(remaining)} left"} • tap to open${pausedSuffix()}",
                endAction = true,
            ),
        )
    }

    private fun pausedSuffix(): String {
        return if (Store.isStrictModeEnabled(this) &&
            AppCatalog.isAccessibilityEnabled(this) &&
            Store.isBlockerPaused(this)
        ) {
            " • prompts paused"
        } else {
            ""
        }
    }

    private fun broadcastBlockerState() {
        try {
            sendBroadcast(
                Intent(BlockerService.ACTION_BLOCKER_STATE_CHANGED).setPackage(packageName),
            )
        } catch (_: Throwable) {
            // Best-effort: the next battery tick refreshes the notification.
        }
    }

    /** End button on the ongoing notification. Restores settings at once. */
    private fun endFromNotification() {
        try {
            val reading = readBattery()
            val level = reading?.first
            if (reading != null) {
                Store.addSample(this, reading.first, reading.second)
                Store.noteBatteryForSession(this, reading.second)
            }
            if (Store.isActive(this)) {
                // Same rule as ending in the app: at/below 30% stays paused
                // until the battery charges above 30%.
                Store.setAutoSuppressed(
                    this,
                    level == null || level <= AutoStartPolicy.LEVEL,
                )
                Store.endSession(this)
                PowerController.restore(this)
                Diag.record(this, "session_ended_notification")
                broadcastBlockerState()
            }
            AutoStartController.sync(this)
            if (isRunning) {
                val fresh = readBattery()
                if (fresh != null) {
                    notify(
                        buildNotification(
                            fresh.first,
                            autoTitle(fresh.first, fresh.second),
                            autoText(fresh.first, fresh.second),
                        ),
                    )
                }
            }
            EventBus.emit("optimizerStatus")
        } catch (_: Throwable) {
            Diag.record(this, "session_end_failed")
        }
    }

    private fun startAutoSession(level: Int, charging: Boolean): SessionState? {
        return try {
            val snapshot = PowerController.snapshot(this)
            if (snapshot != null) {
                Store.saveSnapshot(this, snapshot)
            } else {
                Diag.record(this, "write_settings_missing")
            }
            Store.startSession(
                this,
                startLevel = level,
                targetMinutes = PowerPolicy.TARGET_MINUTES,
                autoStarted = true,
                charging = charging,
            )
            Store.clearSamples(this)
            Store.addSample(this, level, charging)
            Store.setAutoSuppressed(this, false)
            Diag.record(this, "auto_started")
            requestAutoActivationAd()
            EventBus.emit("optimizerStatus")
            Store.session(this)
        } catch (_: Throwable) {
            Store.endSession(this)
            PowerController.restore(this)
            Diag.record(this, "auto_start_failed")
            null
        }
    }

    /**
     * At automatic activation, bring the app up so the fullscreen AdMob ad
     * shows first. Android may block background activity starts; in that case
     * the persisted pending flag makes the next app open show the ad instead.
     */
    private fun requestAutoActivationAd() {
        try {
            Store.setPendingActivationAd(this, true)
            val intent = Intent(this, MainActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                putExtra(MainActivity.EXTRA_AUTO_ACTIVATION, true)
            }
            startActivity(intent)
            // Android can drop a background activity start without throwing;
            // the pending flag above still makes the next app open show the ad.
            Diag.record(this, "auto_activation_launch_requested")
        } catch (_: Throwable) {
            Diag.record(this, "auto_activation_launch_failed")
        }
    }

    private fun autoTitle(level: Int, charging: Boolean): String {
        return when {
            Store.isAutoSuppressed(this) -> "Auto-start paused"
            charging -> "Charging • auto-start waiting"
            level > AutoStartPolicy.LEVEL -> "Auto-start armed"
            level == AutoStartPolicy.LEVEL -> "Power Mode starting"
            else -> "Auto-start waiting for ${AutoStartPolicy.LEVEL}%"
        }
    }

    private fun autoText(level: Int, charging: Boolean): String {
        return when {
            Store.isAutoSuppressed(this) ->
                "Battery $level% • charge above ${AutoStartPolicy.LEVEL}% to re-arm"
            charging && level < AutoStartPolicy.LEVEL ->
                "Battery $level% • charge to ${AutoStartPolicy.LEVEL}% to arm auto-start"
            charging && level == AutoStartPolicy.LEVEL ->
                "Battery $level% • unplug to start Power Mode"
            charging ->
                "Battery $level% • auto-start pauses while charging"
            level > AutoStartPolicy.LEVEL ->
                "Battery $level% • Power Mode starts at ${AutoStartPolicy.LEVEL}%"
            level == AutoStartPolicy.LEVEL ->
                "Battery $level% • starting Power Mode"
            else ->
                "Battery $level% • waits for ${AutoStartPolicy.LEVEL}%"
        }
    }

    private fun readBattery(): Pair<Int, Boolean>? = BatteryReader.read(this)

    private fun formatMinutes(total: Int): String {
        val safe = total.coerceAtLeast(0)
        val hours = safe / 60
        val minutes = safe % 60
        return if (hours > 0) "${hours}h ${minutes.toString().padStart(2, '0')}m" else "${minutes}m"
    }

    private fun buildNotification(
        level: Int,
        title: String,
        text: String,
        endAction: Boolean = false,
    ): Notification {
        val open = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
        val pending = PendingIntent.getActivity(
            this,
            0,
            open,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val builder = if (Build.VERSION.SDK_INT >= 26) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }
        if (endAction) {
            addBlockerAction(builder)
            val endIntent = Intent(this, PowerService::class.java).setAction(ACTION_END_SESSION)
            val endPending = PendingIntent.getService(
                this,
                1,
                endIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            builder.addAction(
                Notification.Action.Builder(
                    Icon.createWithResource(this, R.drawable.ic_stat_power),
                    "End",
                    endPending,
                ).build(),
            )
        }
        return builder
            .setContentTitle(title)
            .setContentText(text)
            .setSmallIcon(R.drawable.ic_stat_power)
            .setColor(0xFFC9FF3D.toInt())
            .setContentIntent(pending)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(Notification.CATEGORY_SERVICE)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setShowWhen(false)
            .build()
    }

    /**
     * Strict mode only: temporary "Pause 30m" / "Resume prompts" action.
     * Safe mode never adds blocker controls because it does not block apps.
     */
    private fun addBlockerAction(builder: Notification.Builder) {
        if (!Store.isActive(this) ||
            !Store.isStrictModeEnabled(this) ||
            !AppCatalog.isAccessibilityEnabled(this)
        ) {
            return
        }
        val paused = Store.isBlockerPaused(this)
        val action = if (paused) ACTION_RESUME_BLOCKER else ACTION_PAUSE_BLOCKER
        val label = if (paused) "Resume prompts" else "Pause 30m"
        val blockerIntent = Intent(this, PowerService::class.java).setAction(action)
        val blockerPending = PendingIntent.getService(
            this,
            2,
            blockerIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        builder.addAction(
            Notification.Action.Builder(
                Icon.createWithResource(this, R.drawable.ic_stat_power),
                label,
                blockerPending,
            ).build(),
        )
    }

    private fun notify(notification: Notification) {
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.notify(NOTIFICATION_ID, notification)
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT < 26) {
            return
        }
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = NotificationChannel(
            CHANNEL_ID,
            getString(R.string.power_notification_channel),
            NotificationManager.IMPORTANCE_LOW,
        )
        channel.description = getString(R.string.power_notification_channel_description)
        channel.setShowBadge(false)
        manager.createNotificationChannel(channel)
    }

    private fun startForegroundCompat(notification: Notification) {
        if (Build.VERSION.SDK_INT >= 34) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE,
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    companion object {
        private const val CHANNEL_ID = "optimizer_power_mode"
        private const val NOTIFICATION_ID = 7701
        const val ACTION_END_SESSION = "com.optimizer.action.END_SESSION"
        const val ACTION_PAUSE_BLOCKER = "com.optimizer.action.PAUSE_BLOCKER"
        const val ACTION_RESUME_BLOCKER = "com.optimizer.action.RESUME_BLOCKER"

        // Test-only drain logger tuning (see drainLogTick).
        private const val DRAIN_INTERVAL_MS = 10_000L
        private const val DEFAULT_DRAIN_SECONDS = 36_000L
        private const val MIN_DRAIN_SECONDS = 30L
        private const val MAX_DRAIN_SECONDS = 43_200L
        private const val DRAIN_STOP_LEVEL = 5
        private const val DRAIN_HEADER =
            "unix_time,cap,charge_counter,current_now,voltage,temp,status," +
                "brightness,brightness_mode,timeout,interactive,policy,active,charging,recent_count"

        @Volatile
        var isRunning: Boolean = false

        fun start(context: Context) {
            val intent = Intent(context, PowerService::class.java)
            if (Build.VERSION.SDK_INT >= 26) {
                context.startForegroundService(intent)
            } else {
                context.startService(intent)
            }
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, PowerService::class.java))
        }

        /** Stop and start the foreground watcher again (manual recovery). */
        fun restart(context: Context) {
            try {
                // Starting an already-running service re-delivers
                // onStartCommand, which refreshes the notification and
                // re-posts the tick without destroying (and restoring
                // settings under) an active session.
                start(context)
            } catch (_: Throwable) {
                Diag.record(context, "watcher_restart_failed")
            }
        }

        /** Ask the running watcher to refresh its notification immediately. */
        fun refresh(context: Context) {
            if (!isRunning) {
                return
            }
            try {
                start(context)
            } catch (_: Throwable) {
                Diag.record(context, "watcher_refresh_failed")
            }
        }
    }
}
