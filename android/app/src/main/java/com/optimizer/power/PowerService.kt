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
import java.io.File

/**
 * Always-on when licensed and the blocker is enabled.
 *
 * Idle: watches the battery and starts Power Mode at 30% (AutoStartPolicy).
 * Active: keeps the power-control loop alive while the user is in another app.
 * The foreground notification is required by Android and shows counts/levels
 * only, never app names.
 */
class PowerService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private var receiverRegistered = false

    // Test-only unplugged drain logger (standaloneTest build only; disabled in
    // debug and release by R.bool.license_test_bypass=false).
    private var drainTestEnabled = false
    private var drainLoopRunning = false
    private var drainStartedAtSec = 0L
    private var drainFinished = false
    private var drainSessionStart = 0L
    private var drainFile: File? = null
    private var drainWakeLock: PowerManager.WakeLock? = null

    private val drainRunnable = object : Runnable {
        override fun run() {
            try {
                drainLogTick()
            } catch (_: Throwable) {
                Diag.record(this@PowerService, "drain_log_failed")
            }
            val active = try {
                Store.isActive(this@PowerService)
            } catch (_: Throwable) {
                false
            }
            if (drainTestEnabled && active && !drainFinished && drainArmed()) {
                try {
                    handler.postDelayed(this, 10_000L)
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
            if (intent?.action != Intent.ACTION_BATTERY_CHANGED) {
                return
            }
            handler.removeCallbacks(tick)
            handler.post(tick)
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
                            "${formatMinutes(remaining)} left • tap to open",
                            endAction = true,
                        ),
                    )
                }
            }
            if (Store.isActive(this)) {
                ensureDrainLoop()
            }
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

    private fun ensureDrainLoop() {
        if (!drainTestEnabled) {
            return
        }
        // Never hold the screen on or log unless a measurement run has been
        // explicitly armed by creating drain_arm in the app's external files.
        if (!drainArmed()) {
            releaseDrainWakeLock()
            return
        }
        val session = Store.session(this) ?: return
        if (session.startedAt != drainSessionStart) {
            drainSessionStart = session.startedAt
            drainStartedAtSec = 0L
            drainFinished = false
            drainFile = null
        }
        if (drainFinished || drainLoopRunning) {
            return
        }
        // Hold the screen on from session start so the phone does not sleep
        // or lock before the USB cable is pulled for the unplugged run.
        acquireDrainWakeLock()
        drainLoopRunning = true
        try {
            handler.postDelayed(drainRunnable, 10_000L)
        } catch (_: Throwable) {
            drainLoopRunning = false
        }
    }

    private fun drainLogTick() {
        if (!drainTestEnabled || !drainArmed()) {
            return
        }
        val session = Store.session(this) ?: return
        if (session.startedAt != drainSessionStart) {
            return
        }
        val reading = BatteryReader.read(this) ?: return
        if (reading.second) {
            return
        }
        val brightness = try {
            Settings.System.getInt(
                contentResolver,
                Settings.System.SCREEN_BRIGHTNESS,
                0,
            )
        } catch (_: Throwable) {
            0
        }
        // Wait until Power Mode has applied its clamped brightness.
        if (brightness > 200) {
            return
        }
        val now = System.currentTimeMillis() / 1000L
        if (drainStartedAtSec == 0L) {
            drainStartedAtSec = now
            acquireDrainWakeLock()
            val dir = getExternalFilesDir(null) ?: filesDir
            val file = File(dir, "drain_B_sys.csv")
            drainFile = file
            try {
                file.writeText("")
                File(dir, "drain_B_done").delete()
            } catch (_: Throwable) {
                Diag.record(this, "drain_write_failed")
            }
        }
        if (now - drainStartedAtSec > 1_110L) {
            finishDrain()
            return
        }
        appendDrainRow(now)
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
        val status = when (intent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1) {
            BatteryManager.BATTERY_STATUS_CHARGING -> "Charging"
            BatteryManager.BATTERY_STATUS_DISCHARGING -> "Discharging"
            BatteryManager.BATTERY_STATUS_FULL -> "Full"
            BatteryManager.BATTERY_STATUS_NOT_CHARGING -> "Not charging"
            else -> "Unknown"
        }
        val line = "$nowSec,$cap,$charge,$current,$voltage,$temp,$status\n"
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

    private fun finishDrain() {
        drainFinished = true
        releaseDrainWakeLock()
        try {
            val dir = getExternalFilesDir(null) ?: filesDir
            File(dir, "drain_B_done").writeText("done\n")
        } catch (_: Throwable) {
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
                "Battery $level% • ${decision.level.name} • tap to open",
                endAction = true,
            ),
        )
        EventBus.emit("optimizerStatus")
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
            EventBus.emit("optimizerStatus")
            Store.session(this)
        } catch (_: Throwable) {
            Store.endSession(this)
            PowerController.restore(this)
            Diag.record(this, "auto_start_failed")
            null
        }
    }

    private fun autoTitle(level: Int, charging: Boolean): String {
        return when {
            Store.isAutoSuppressed(this) -> "Auto-start paused"
            charging -> "Charging • auto-start waiting"
            level > AutoStartPolicy.LEVEL -> "Auto-start armed"
            else -> "Power Mode starting"
        }
    }

    private fun autoText(level: Int, charging: Boolean): String {
        return when {
            Store.isAutoSuppressed(this) ->
                "Battery $level% • charge above ${AutoStartPolicy.LEVEL}% to re-arm"
            charging && level <= AutoStartPolicy.LEVEL ->
                "Battery $level% • unplug to start Power Mode"
            charging ->
                "Battery $level% • auto-start pauses while charging"
            level > AutoStartPolicy.LEVEL ->
                "Battery $level% • Power Mode starts at ${AutoStartPolicy.LEVEL}%"
            else ->
                "Battery $level% • starting Power Mode"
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
