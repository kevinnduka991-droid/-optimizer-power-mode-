package com.optimizer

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
import android.os.SystemClock
import android.provider.Settings
import com.optimizer.power.BatteryCharging
import com.optimizer.power.PowerPolicy
import com.optimizer.power.PolicyInput
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Test-only daily-use logger for the realistic-use A/B proof.
 *
 * Lives only in the standaloneTest source set. It logs normal phone use with
 * no screen wake lock, no battery mock and no forced charging: battery,
 * charge counter, current, screen state, brightness/timeout, screen-on time
 * and unlock count once a minute (plus throttled battery/screen events).
 * Power Mode itself is left completely untouched, so arm A can run with
 * Power Mode off and arm B with the normal 30% watcher and auto-start.
 *
 * Control from the host (shell has access to the app's external files dir):
 *   am start-foreground-service -n com.optimizer/.DailyLoggerService \
 *       --es action start --es label A1
 *   am start-foreground-service -n com.optimizer/.DailyLoggerService \
 *       --es action stop
 */
class DailyLoggerService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private var label = ""
    private var running = false
    private var waitingForUnplug = false
    private var unplugSeen = false
    private var pendingDurationMin = 0
    private var durationMin = 0
    private var startedAtWall = 0L
    private var lastSampleWall = 0L
    private var screenOnMs = 0L
    private var screenOnSince = 0L
    private var unlocks = 0
    private var receiversRegistered = false

    private fun prefs() = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private fun logDir(): File {
        val dir = getExternalFilesDir(null) ?: filesDir
        if (!dir.exists()) {
            dir.mkdirs()
        }
        return dir
    }

    private fun csvFile(): File = File(logDir(), "daily_${label}_sys.csv")
    private fun metaFile(): File = File(logDir(), "daily_${label}_meta.txt")
    private fun stopFile(): File = File(logDir(), "daily_${label}_stop.txt")

    private val tick = object : Runnable {
        override fun run() {
            if (!running) {
                return
            }
            if (durationMin > 0 && System.currentTimeMillis() - startedAtWall >= durationMin * 60_000L) {
                try {
                    stopInternal()
                } catch (_: Throwable) {
                    stopSelf()
                }
                return
            }
            try {
                sample(force = false)
            } catch (_: Throwable) {
                Diag.record(this@DailyLoggerService, "daily_log_failed")
            }
            try {
                handler.postDelayed(this, SAMPLE_INTERVAL_MS)
            } catch (_: Throwable) {
                // Service is going away.
            }
        }
    }

    private val waitForUnplug = object : Runnable {
        override fun run() {
            if (!waitingForUnplug) {
                return
            }
            if (!isChargingNow()) {
                // Confirm with a second reading so the first CSV row is unplugged.
                if (!unplugSeen) {
                    unplugSeen = true
                    try {
                        handler.postDelayed(this, UNPLUG_CONFIRM_MS)
                    } catch (_: Throwable) {
                    }
                    return
                }
                waitingForUnplug = false
                unplugSeen = false
                try {
                    startForegroundCompat(buildNotification(label, waiting = false))
                    begin(label, pendingDurationMin)
                } catch (_: Throwable) {
                    Diag.record(this@DailyLoggerService, "daily_log_failed")
                    stopSelf()
                }
                return
            }
            unplugSeen = false
            try {
                handler.postDelayed(this, UNPLUG_POLL_MS)
            } catch (_: Throwable) {
            }
        }
    }

    private val batteryReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action != Intent.ACTION_BATTERY_CHANGED) {
                return
            }
            try {
                sample(force = false)
            } catch (_: Throwable) {
                Diag.record(this@DailyLoggerService, "daily_log_failed")
            }
        }
    }

    private val screenReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            when (intent?.action) {
                Intent.ACTION_SCREEN_ON -> {
                    if (screenOnSince == 0L) {
                        screenOnSince = SystemClock.elapsedRealtime()
                    }
                }
                Intent.ACTION_SCREEN_OFF -> {
                    closeScreenOn()
                }
                Intent.ACTION_USER_PRESENT -> {
                    unlocks += 1
                }
                else -> return
            }
            try {
                sample(force = true)
            } catch (_: Throwable) {
                Diag.record(this@DailyLoggerService, "daily_log_failed")
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        try {
            createChannel()
        } catch (_: Throwable) {
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val testBuild = try {
            resources.getBoolean(R.bool.license_test_bypass)
        } catch (_: Throwable) {
            false
        }
        if (!testBuild) {
            stopSelf()
            return START_NOT_STICKY
        }
        val action = intent?.getStringExtra(EXTRA_ACTION)?.lowercase(Locale.US) ?: "resume"
        try {
            if (action == ACTION_STOP) {
                startForegroundCompat(buildNotification(label.ifEmpty { "—" }))
                stopInternal()
                return START_NOT_STICKY
            }
            if (action == ACTION_START) {
                val requested = (intent?.getStringExtra(EXTRA_LABEL) ?: "")
                    .uppercase(Locale.US)
                    .replace(Regex("[^A-Z0-9_]"), "")
                    .take(8)
                    .ifEmpty { "A1" }
                val deferred = intent?.getBooleanExtra(EXTRA_DEFERRED_START, false) == true
                val requestedDuration =
                    (intent?.getIntExtra(EXTRA_DURATION_MIN, 0) ?: 0).coerceAtLeast(0)
                if (waitingForUnplug && requested != label) {
                    waitingForUnplug = false
                    handler.removeCallbacksAndMessages(null)
                }
                if (running && requested != label) {
                    finishActive(markStop = true)
                }
                if (!running) {
                    label = requested
                    if (deferred && isChargingNow()) {
                        waitingForUnplug = true
                        unplugSeen = false
                        pendingDurationMin = requestedDuration
                        startForegroundCompat(buildNotification(label, waiting = true))
                        handler.removeCallbacksAndMessages(null)
                        handler.postDelayed(waitForUnplug, UNPLUG_POLL_MS)
                    } else {
                        startForegroundCompat(buildNotification(label))
                        begin(label, requestedDuration)
                    }
                } else {
                    startForegroundCompat(buildNotification(label))
                }
                return START_STICKY
            }
            // System restart (null intent) or resume: continue only if active.
            if (!running) {
                if (!prefs().getBoolean(KEY_ACTIVE, false)) {
                    stopSelf()
                    return START_NOT_STICKY
                }
                label = prefs().getString(KEY_LABEL, "A1") ?: "A1"
                begin(label, prefs().getInt(KEY_DURATION_MIN, 0))
            }
            startForegroundCompat(buildNotification(label))
            return START_STICKY
        } catch (_: Throwable) {
            Diag.record(this, "daily_log_failed")
            stopSelf()
            return START_NOT_STICKY
        }
    }

    private fun isChargingNow(): Boolean {
        val intent = try {
            val filter = IntentFilter(Intent.ACTION_BATTERY_CHANGED)
            if (Build.VERSION.SDK_INT >= 33) {
                registerReceiver(null, filter, Context.RECEIVER_NOT_EXPORTED)
            } else {
                @Suppress("DEPRECATION")
                registerReceiver(null, filter)
            }
        } catch (_: Throwable) {
            null
        } ?: return true
        val plugged = intent.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0)
        val statusCode = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
        return BatteryCharging.isPluggedOrCharging(plugged, statusCode)
    }

    private fun stopInternal() {
        waitingForUnplug = false
        unplugSeen = false
        handler.removeCallbacksAndMessages(null)
        if (running) {
            try {
                sample(force = true)
            } catch (_: Throwable) {
            }
            writeStop()
            running = false
            prefs().edit().putBoolean(KEY_ACTIVE, false).apply()
        }
        finishService()
    }

    private fun begin(newLabel: String, newDurationMin: Int) {
        val p = prefs()
        val same = p.getString(KEY_LABEL, "") == newLabel && p.getBoolean(KEY_ACTIVE, false)
        if (!same) {
            p.edit()
                .putString(KEY_LABEL, newLabel)
                .putLong(KEY_STARTED_AT, System.currentTimeMillis())
                .putLong(KEY_SCREEN_ON_MS, 0L)
                .putInt(KEY_UNLOCKS, 0)
                .putInt(KEY_DURATION_MIN, newDurationMin)
                .putBoolean(KEY_ACTIVE, true)
                .apply()
            screenOnMs = 0L
            unlocks = 0
            durationMin = newDurationMin
        } else {
            screenOnMs = p.getLong(KEY_SCREEN_ON_MS, 0L)
            unlocks = p.getInt(KEY_UNLOCKS, 0)
            durationMin = p.getInt(KEY_DURATION_MIN, newDurationMin)
        }
        waitingForUnplug = false
        val nowElapsed = SystemClock.elapsedRealtime()
        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
        screenOnSince = if (pm?.isInteractive == true) nowElapsed else 0L
        startedAtWall = p.getLong(KEY_STARTED_AT, System.currentTimeMillis())
        running = true
        lastSampleWall = 0L
        ensureCsvHeader()
        writeMetaIfNeeded()
        registerReceivers()
        handler.removeCallbacksAndMessages(null)
        handler.post(tick)
        try {
            sample(force = true)
        } catch (_: Throwable) {
            Diag.record(this, "daily_log_failed")
        }
        Diag.record(this, "daily_log_started")
    }

    private fun finishActive(markStop: Boolean) {
        if (!running) {
            return
        }
        try {
            sample(force = true)
        } catch (_: Throwable) {
        }
        if (markStop) {
            writeStop()
        }
        running = false
        prefs().edit().putBoolean(KEY_ACTIVE, false).apply()
        handler.removeCallbacksAndMessages(null)
        unregisterReceivers()
    }

    private fun finishService() {
        unregisterReceivers()
        try {
            if (Build.VERSION.SDK_INT >= 24) {
                stopForeground(STOP_FOREGROUND_REMOVE)
            } else {
                @Suppress("DEPRECATION")
                stopForeground(true)
            }
        } catch (_: Throwable) {
        }
        stopSelf()
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        unregisterReceivers()
        try {
            if (running) {
                sample(force = true)
            }
        } catch (_: Throwable) {
        }
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun registerReceivers() {
        if (receiversRegistered) {
            return
        }
        try {
            val batteryFilter = IntentFilter(Intent.ACTION_BATTERY_CHANGED)
            val screenFilter = IntentFilter().apply {
                addAction(Intent.ACTION_SCREEN_ON)
                addAction(Intent.ACTION_SCREEN_OFF)
                addAction(Intent.ACTION_USER_PRESENT)
            }
            if (Build.VERSION.SDK_INT >= 33) {
                registerReceiver(batteryReceiver, batteryFilter, Context.RECEIVER_NOT_EXPORTED)
                registerReceiver(screenReceiver, screenFilter, Context.RECEIVER_NOT_EXPORTED)
            } else {
                @Suppress("DEPRECATION")
                registerReceiver(batteryReceiver, batteryFilter)
                @Suppress("DEPRECATION")
                registerReceiver(screenReceiver, screenFilter)
            }
            receiversRegistered = true
        } catch (_: Throwable) {
            Diag.record(this, "daily_log_failed")
        }
    }

    private fun unregisterReceivers() {
        if (!receiversRegistered) {
            return
        }
        try {
            unregisterReceiver(batteryReceiver)
        } catch (_: Throwable) {
        }
        try {
            unregisterReceiver(screenReceiver)
        } catch (_: Throwable) {
        }
        receiversRegistered = false
    }

    private fun closeScreenOn() {
        if (screenOnSince > 0L) {
            val now = SystemClock.elapsedRealtime()
            if (now >= screenOnSince) {
                screenOnMs += now - screenOnSince
            }
            screenOnSince = 0L
        }
    }

    private fun screenOnTotalMs(): Long {
        var total = screenOnMs
        if (screenOnSince > 0L) {
            val now = SystemClock.elapsedRealtime()
            if (now >= screenOnSince) {
                total += now - screenOnSince
            }
        }
        return total
    }

    private fun ensureCsvHeader() {
        val file = csvFile()
        try {
            if (!file.exists() || file.length() == 0L) {
                file.writeText(CSV_HEADER + "\n")
            }
        } catch (_: Throwable) {
            Diag.record(this, "daily_log_failed")
        }
    }

    private fun writeMetaIfNeeded() {
        val file = metaFile()
        if (file.exists() && file.length() > 0L) {
            return
        }
        try {
            val pkg = packageManager.getPackageInfo(packageName, 0)
            @Suppress("DEPRECATION")
            val versionCode = pkg.versionCode
            val version = "${pkg.versionName ?: "?"} (code $versionCode)"
            val bm = getSystemService(Context.BATTERY_SERVICE) as? BatteryManager
            val cap = try {
                bm?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) ?: -1
            } catch (_: Throwable) {
                -1
            }
            val counter = try {
                bm?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CHARGE_COUNTER) ?: 0
            } catch (_: Throwable) {
                0
            }
            val brightness = Settings.System.getInt(
                contentResolver,
                Settings.System.SCREEN_BRIGHTNESS,
                -1,
            )
            val mode = Settings.System.getInt(
                contentResolver,
                Settings.System.SCREEN_BRIGHTNESS_MODE,
                -1,
            )
            val timeout = Settings.System.getInt(
                contentResolver,
                Settings.System.SCREEN_OFF_TIMEOUT,
                -1,
            )
            val text = buildString {
                appendLine("label=$label")
                appendLine("started_at=${isoTime(startedAtWall)}")
                appendLine("device=${Build.MANUFACTURER} ${Build.MODEL}")
                appendLine("android=${Build.VERSION.RELEASE} sdk=${Build.VERSION.SDK_INT}")
                appendLine("app_version=$version")
                appendLine("start_cap=$cap")
                appendLine("start_charge_counter=$counter")
                appendLine("start_brightness=$brightness")
                appendLine("start_brightness_mode=$mode")
                appendLine("start_timeout=$timeout")
                appendLine("logger=daily-use-v1 no-wakelock no-mock")
            }
            file.writeText(text)
        } catch (_: Throwable) {
            Diag.record(this, "daily_log_failed")
        }
    }

    private fun writeStop() {
        try {
            val p = prefs()
            val now = System.currentTimeMillis()
            val bm = getSystemService(Context.BATTERY_SERVICE) as? BatteryManager
            val cap = try {
                bm?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY) ?: -1
            } catch (_: Throwable) {
                -1
            }
            val counter = try {
                bm?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CHARGE_COUNTER) ?: 0
            } catch (_: Throwable) {
                0
            }
            stopFile().writeText(
                "label=$label\n" +
                    "stopped_at=${isoTime(now)}\n" +
                    "end_cap=$cap\n" +
                    "end_charge_counter=$counter\n" +
                    "screen_on_ms=${screenOnTotalMs()}\n" +
                    "unlocks=$unlocks\n",
            )
            p.edit()
                .putLong(KEY_SCREEN_ON_MS, screenOnTotalMs())
                .putInt(KEY_UNLOCKS, unlocks)
                .apply()
            Diag.record(this, "daily_log_stopped")
        } catch (_: Throwable) {
            Diag.record(this, "daily_log_failed")
        }
    }

    private fun sample(force: Boolean) {
        if (!running || label.isEmpty()) {
            return
        }
        val nowWall = System.currentTimeMillis()
        if (!force && lastSampleWall > 0L && nowWall - lastSampleWall < MIN_SAMPLE_GAP_MS) {
            return
        }
        val filter = IntentFilter(Intent.ACTION_BATTERY_CHANGED)
        val intent: Intent = try {
            if (Build.VERSION.SDK_INT >= 33) {
                registerReceiver(null, filter, Context.RECEIVER_NOT_EXPORTED)
            } else {
                @Suppress("DEPRECATION")
                registerReceiver(null, filter)
            } ?: return
        } catch (_: Throwable) {
            return
        }
        val levelRaw = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
        val scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, 100)
        val stickyLevel = if (levelRaw >= 0 && scale > 0) levelRaw * 100 / scale else 0
        val bm = getSystemService(Context.BATTERY_SERVICE) as? BatteryManager
        val capacityLevel = try {
            bm?.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
                ?.takeIf { it in 0..100 }
        } catch (_: Throwable) {
            null
        }
        val cap = BatteryCharging.chooseLevel(stickyLevel, capacityLevel)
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
        val voltage = (intent.getIntExtra(BatteryManager.EXTRA_VOLTAGE, 0)) * 1000
        val temp = intent.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, 0)
        val statusCode = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
        val plugged = intent.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0)
        val charging = BatteryCharging.isPluggedOrCharging(plugged, statusCode)
        val status = when (statusCode) {
            BatteryManager.BATTERY_STATUS_CHARGING -> "Charging"
            BatteryManager.BATTERY_STATUS_DISCHARGING -> "Discharging"
            BatteryManager.BATTERY_STATUS_NOT_CHARGING -> "NotCharging"
            BatteryManager.BATTERY_STATUS_FULL -> "Full"
            else -> "Unknown"
        }
        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager
        val interactive = pm?.isInteractive == true
        val brightness = Settings.System.getInt(
            contentResolver,
            Settings.System.SCREEN_BRIGHTNESS,
            -1,
        )
        val brightnessMode = Settings.System.getInt(
            contentResolver,
            Settings.System.SCREEN_BRIGHTNESS_MODE,
            -1,
        )
        val timeout = Settings.System.getInt(
            contentResolver,
            Settings.System.SCREEN_OFF_TIMEOUT,
            -1,
        )
        val session = Store.session(this)
        val active = session != null
        val elapsedMinutes = if (active) Store.elapsedMinutes(this) else 0
        val policy = if (session != null) {
            PowerPolicy.decide(
                PolicyInput(
                    batteryLevel = cap,
                    startLevel = session.startLevel,
                    elapsedMinutes = elapsedMinutes,
                    targetMinutes = session.targetMinutes,
                    charging = charging,
                ),
            ).level.name.lowercase(Locale.US)
        } else {
            "off"
        }
        val recent = try {
            Store.recentPackages(this).size
        } catch (_: Throwable) {
            0
        }
        val elapsedSec = ((nowWall - startedAtWall) / 1000L).coerceAtLeast(0L)
        val line = "$nowWall,$elapsedSec,$cap,$charge,$current,$voltage,$temp,$status," +
            "$plugged,${bool(charging)},$brightness,$brightnessMode,$timeout," +
            "${bool(interactive)},${screenOnTotalMs()},$unlocks,${bool(active)}," +
            "${bool(session?.autoStarted == true)},${session?.startLevel ?: 0}," +
            "$elapsedMinutes,$recent\n"
        try {
            csvFile().appendText(line)
        } catch (_: Throwable) {
            Diag.record(this, "daily_log_failed")
            return
        }
        lastSampleWall = nowWall
        try {
            prefs().edit()
                .putLong(KEY_SCREEN_ON_MS, screenOnTotalMs())
                .putInt(KEY_UNLOCKS, unlocks)
                .apply()
        } catch (_: Throwable) {
        }
    }

    private fun bool(value: Boolean): String = if (value) "true" else "false"

    private fun isoTime(ms: Long): String {
        return SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssZ", Locale.US).format(Date(ms))
    }

    private fun createChannel() {
        if (Build.VERSION.SDK_INT < 26) {
            return
        }
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val channel = NotificationChannel(
            CHANNEL_ID,
            "QuickRecharge daily logger (test build)",
            NotificationManager.IMPORTANCE_LOW,
        )
        channel.description = "Test-only realistic-use logger; no wake lock."
        channel.setShowBadge(false)
        manager.createNotificationChannel(channel)
    }

    private fun buildNotification(activeLabel: String, waiting: Boolean = false): Notification {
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
        val text = if (waiting) {
            "Test day $activeLabel • waiting for charger unplug"
        } else {
            "Test day $activeLabel • normal use, no wake lock"
        }
        return builder
            .setContentTitle("QuickRecharge daily logger")
            .setContentText(text)
            .setSmallIcon(R.drawable.ic_stat_power)
            .setColor(0xFFC9FF3D.toInt())
            .setContentIntent(pending)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(Notification.CATEGORY_SERVICE)
            .setShowWhen(false)
            .build()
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
        const val ACTION_START = "start"
        const val ACTION_STOP = "stop"
        const val EXTRA_ACTION = "action"
        const val EXTRA_LABEL = "label"
        const val EXTRA_DEFERRED_START = "deferred_start"
        const val EXTRA_DURATION_MIN = "duration_min"
        private const val CHANNEL_ID = "optimizer_daily_logger"
        private const val NOTIFICATION_ID = 7702
        private const val SAMPLE_INTERVAL_MS = 60_000L
        private const val MIN_SAMPLE_GAP_MS = 20_000L
        private const val UNPLUG_POLL_MS = 1_000L
        private const val UNPLUG_CONFIRM_MS = 1_500L
        private const val PREFS_NAME = "daily_logger"
        private const val KEY_LABEL = "label"
        private const val KEY_STARTED_AT = "started_at"
        private const val KEY_SCREEN_ON_MS = "screen_on_ms"
        private const val KEY_UNLOCKS = "unlocks"
        private const val KEY_ACTIVE = "active"
        private const val KEY_DURATION_MIN = "duration_min"
        private const val CSV_HEADER =
            "unix_time,elapsed_s,cap,charge_counter,current_now,voltage,temp,status," +
                "plugged,charging,brightness,brightness_mode,timeout,interactive," +
                "screen_on_ms,unlocks,active,auto_started,start_level,elapsed_minutes," +
                "recent_count"
    }
}
