package com.optimizer.power

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.os.Build

/**
 * Pure rule for "is a charger connected".
 *
 * The ints mirror BatteryManager.BATTERY_PLUGGED_* (0 = unplugged) and
 * BatteryManager.BATTERY_STATUS_* (CHARGING = 2, FULL = 5), kept here so the
 * rule can be tested on the JVM without Android stubs.
 */
object BatteryCharging {
    fun isPluggedOrCharging(plugged: Int, status: Int): Boolean =
        plugged != 0 || status == 2 || status == 5
}

/**
 * Reads the battery level and charger state from the sticky battery broadcast.
 *
 * Android 15's BatteryManager.isCharging() follows BatteryStats, which reports
 * "not charging" whenever the level is flat or falling even while a charger is
 * plugged in (for example a weak 500 mA USB port with the screen on). The 30%
 * watcher and the pause-while-plugged rule need "is a charger connected".
 */
object BatteryReader {
    fun read(context: Context): Pair<Int, Boolean>? {
        return try {
            val filter = IntentFilter(Intent.ACTION_BATTERY_CHANGED)
            val intent: Intent = if (Build.VERSION.SDK_INT >= 33) {
                context.registerReceiver(null, filter, Context.RECEIVER_NOT_EXPORTED)
            } else {
                @Suppress("DEPRECATION")
                context.registerReceiver(null, filter)
            } ?: return null
            fromIntent(intent)
        } catch (_: Throwable) {
            null
        }
    }

    fun fromIntent(intent: Intent): Pair<Int, Boolean>? {
        val level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
        val scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, 100)
        if (level < 0 || scale <= 0) {
            return null
        }
        val plugged = intent.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0)
        val status = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
        val pct = (level * 100 / scale).coerceIn(0, 100)
        return pct to BatteryCharging.isPluggedOrCharging(plugged, status)
    }
}
