package com.optimizer.power

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.BatteryManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import com.optimizer.EventBus
import com.optimizer.MainActivity
import com.optimizer.R
import com.optimizer.Store

/**
 * Keeps the decision loop alive while the user is inside an allowed app and
 * the React Native activity is in the background.
 */
class PowerService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private lateinit var batteryManager: BatteryManager

    private val tick = object : Runnable {
        override fun run() {
            try {
                doTick()
            } finally {
                if (Store.isActive(this@PowerService)) {
                    handler.postDelayed(this, 60_000L)
                }
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        batteryManager = getSystemService(Context.BATTERY_SERVICE) as BatteryManager
        createChannel()
        startForegroundCompat(buildNotification(0, "starting", "Preparing power control"))
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (!Store.isActive(this)) {
            stopSelf()
            return START_NOT_STICKY
        }
        val session = Store.session(this)
        if (session != null) {
            val elapsed = elapsedMinutes(session)
            val remaining = (session.targetMinutes - elapsed).coerceAtLeast(0)
            startForegroundCompat(
                buildNotification(
                    readBattery().first,
                    "Power Mode",
                    "${formatMinutes(remaining)} left • tap to open",
                ),
            )
        }
        handler.removeCallbacks(tick)
        handler.post(tick)
        return START_STICKY
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        // Never leave the phone dim after the service dies.
        PowerController.restore(this)
        EventBus.emit("optimizerStatus")
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun doTick() {
        val session = Store.session(this) ?: run {
            stopSelf()
            return
        }
        val (level, charging) = readBattery()
        val elapsed = elapsedMinutes(session)
        val input = PolicyInput(
            batteryLevel = level,
            startLevel = session.startLevel,
            elapsedMinutes = elapsed,
            targetMinutes = session.targetMinutes,
            charging = charging,
        )
        val decision = PowerPolicy.decide(input)
        Store.addSample(this, level, charging)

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
                PowerController.trimBackground(this, Store.whitelist(this))
            }
        }

        val remaining = (session.targetMinutes - elapsed).coerceAtLeast(0)
        notify(
            buildNotification(
                level,
                if (remaining <= 0) "Target reached" else "${formatMinutes(remaining)} left",
                "Battery $level% • ${decision.level.name} • tap to open",
            ),
        )
        EventBus.emit("optimizerStatus")
    }

    private fun readBattery(): Pair<Int, Boolean> {
        return try {
            val capacity = batteryManager.getIntProperty(
                BatteryManager.BATTERY_PROPERTY_CAPACITY,
            )
            val charging = batteryManager.isCharging
            if (capacity in 0..100) {
                capacity to charging
            } else {
                stickyBattery()
            }
        } catch (_: Throwable) {
            stickyBattery()
        }
    }

    private fun stickyBattery(): Pair<Int, Boolean> {
        return try {
            val intent = registerReceiver(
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

    private fun elapsedMinutes(session: com.optimizer.SessionState): Int {
        val elapsedMs = System.currentTimeMillis() - session.startedAt
        return (elapsedMs / 60_000L).toInt().coerceAtLeast(0)
    }

    private fun formatMinutes(total: Int): String {
        val safe = total.coerceAtLeast(0)
        val hours = safe / 60
        val minutes = safe % 60
        return if (hours > 0) "${hours}h ${minutes.toString().padStart(2, '0')}m" else "${minutes}m"
    }

    private fun buildNotification(level: Int, title: String, text: String): Notification {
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
    }
}
