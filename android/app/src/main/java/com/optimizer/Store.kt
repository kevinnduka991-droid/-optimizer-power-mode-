package com.optimizer

import android.content.Context
import android.content.SharedPreferences
import com.optimizer.blocker.StrictModePolicy
import com.optimizer.power.SessionClock
import com.optimizer.power.UsagePolicy
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

data class SessionState(
    val startedAt: Long,
    val startLevel: Int,
    val targetMinutes: Int,
    val autoStarted: Boolean,
)

data class SettingsSnapshot(
    val brightness: Int,
    val brightnessMode: Int,
    val timeout: Int,
)

data class BatterySample(
    val id: String,
    val at: Long,
    val level: Int,
    val charging: Boolean,
)

/**
 * All on-device state.
 *
 * The recent-use map lives here in private SharedPreferences and nowhere else:
 * package names are never uploaded, logged or written into diagnostics.
 * v8 has no allow-list; what matters is when an app last came to the front.
 */
object Store {
    private const val FILE = "optimizer_state"
    private const val KEY_ACTIVE = "session_active"
    private const val KEY_STARTED = "session_started"
    private const val KEY_START_LEVEL = "session_start_level"
    private const val KEY_TARGET = "session_target"
    private const val KEY_AUTO_STARTED = "session_auto_started"
    private const val KEY_ELAPSED_MS = "session_elapsed_ms"
    private const val KEY_CLOCK_AT = "session_clock_at"
    private const val KEY_CLOCK_CHARGING = "session_clock_charging"
    private const val KEY_CHARGED_DURING = "session_charged_during"
    private const val KEY_BLOCKED = "blocked_count"
    private const val KEY_TRIMMED = "trimmed_count"
    private const val KEY_SNAPSHOT = "settings_snapshot"
    private const val KEY_SAMPLES = "samples"
    private const val KEY_USAGE = "usage_last_foreground"
    private const val KEY_AUTO_SUPPRESSED = "auto_start_suppressed"
    private const val KEY_WATCHER_TICK = "watcher_last_tick"
    private const val KEY_WATCHER_PAUSED = "watcher_paused"
    private const val KEY_STRICT_MODE = "strict_mode_enabled"
    private const val KEY_BLOCKER_PAUSED_UNTIL = "blocker_paused_until"
    private const val KEY_LICENSE = "license_entitlement"
    private const val KEY_TRIAL_STARTED = "trial_started_at"
    private const val KEY_PENDING_ACTIVATION_AD = "pending_activation_ad"
    private const val KEY_CRASH_OPT_IN = "crash_reports_opt_in"
    private const val MAX_SAMPLES = 500
    private const val MAX_USAGE_ENTRIES = 300
    private const val USAGE_RETENTION_MS = 7L * 24 * 60 * 60 * 1000
    private val lock = Any()

    private fun prefs(context: Context): SharedPreferences =
        context.applicationContext.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    fun isActive(context: Context): Boolean = prefs(context).getBoolean(KEY_ACTIVE, false)

    fun session(context: Context): SessionState? {
        val p = prefs(context)
        if (!p.getBoolean(KEY_ACTIVE, false)) {
            return null
        }
        val started = p.getLong(KEY_STARTED, 0L)
        if (started <= 0L) {
            return null
        }
        return SessionState(
            startedAt = started,
            startLevel = p.getInt(KEY_START_LEVEL, 100),
            targetMinutes = p.getInt(KEY_TARGET, 600).coerceIn(1, 720),
            autoStarted = p.getBoolean(KEY_AUTO_STARTED, false),
        )
    }

    fun startSession(
        context: Context,
        startLevel: Int,
        targetMinutes: Int,
        autoStarted: Boolean = false,
        charging: Boolean = false,
    ) {
        synchronized(lock) {
            val now = System.currentTimeMillis()
            prefs(context).edit()
                .putBoolean(KEY_ACTIVE, true)
                .putLong(KEY_STARTED, now)
                .putInt(KEY_START_LEVEL, startLevel.coerceIn(0, 100))
                .putInt(KEY_TARGET, targetMinutes.coerceIn(1, 720))
                .putBoolean(KEY_AUTO_STARTED, autoStarted)
                .putLong(KEY_ELAPSED_MS, 0L)
                .putLong(KEY_CLOCK_AT, now)
                .putBoolean(KEY_CLOCK_CHARGING, charging)
                .putBoolean(KEY_CHARGED_DURING, charging)
                .putInt(KEY_BLOCKED, 0)
                .putInt(KEY_TRIMMED, 0)
                .putLong(KEY_BLOCKER_PAUSED_UNTIL, 0L)
                .remove(KEY_SAMPLES)
                .apply()
        }
    }

    fun endSession(context: Context) {
        synchronized(lock) {
            prefs(context).edit()
                .putBoolean(KEY_ACTIVE, false)
                .remove(KEY_ELAPSED_MS)
                .remove(KEY_CLOCK_AT)
                .remove(KEY_CLOCK_CHARGING)
                .remove(KEY_CHARGED_DURING)
                .putLong(KEY_BLOCKER_PAUSED_UNTIL, 0L)
                .apply()
        }
    }

    /**
     * Accrue session runtime only while the phone is on battery and return
     * whole elapsed minutes. Charging pauses Power Mode, so charging time
     * must not inflate the active clock or summary card. Writes are
     * throttled to 15 s (or a charging-state change) so status polling does
     * not wake storage every second.
     */
    fun noteBatteryForSession(
        context: Context,
        charging: Boolean,
        now: Long = System.currentTimeMillis(),
    ): Int {
        synchronized(lock) {
            val p = prefs(context)
            if (!p.getBoolean(KEY_ACTIVE, false)) {
                return 0
            }
            val savedAt = p.getLong(KEY_CLOCK_AT, 0L)
            val lastAt = if (savedAt > 0L) savedAt else now
            val wasCharging = p.getBoolean(KEY_CLOCK_CHARGING, charging)
            val stored = p.getLong(KEY_ELAPSED_MS, 0L).coerceAtLeast(0L)
            val updated = SessionClock.advance(
                accumulatedMs = stored,
                lastAt = lastAt,
                wasCharging = wasCharging,
                now = now,
                charging = charging,
            )
            val changedCharging = charging != wasCharging
            val shouldPersist = changedCharging || now < lastAt || now - lastAt >= 15_000L
            if (shouldPersist) {
                val editor = p.edit()
                    .putLong(KEY_ELAPSED_MS, updated)
                    .putLong(KEY_CLOCK_AT, now)
                    .putBoolean(KEY_CLOCK_CHARGING, charging)
                if (charging) {
                    editor.putBoolean(KEY_CHARGED_DURING, true)
                }
                editor.apply()
            }
            return SessionClock.minutes(updated)
        }
    }

    /** Stored on-battery minutes, used when no fresh battery reading exists. */
    fun elapsedMinutes(context: Context): Int {
        val p = prefs(context)
        if (!p.getBoolean(KEY_ACTIVE, false)) {
            return 0
        }
        return SessionClock.minutes(p.getLong(KEY_ELAPSED_MS, 0L))
    }

    fun chargedDuringSession(context: Context): Boolean {
        val p = prefs(context)
        return p.getBoolean(KEY_ACTIVE, false) &&
            p.getBoolean(KEY_CHARGED_DURING, false)
    }

    fun blockedCount(context: Context): Int = prefs(context).getInt(KEY_BLOCKED, 0)

    fun addBlocked(context: Context) {
        synchronized(lock) {
            val p = prefs(context)
            p.edit().putInt(KEY_BLOCKED, p.getInt(KEY_BLOCKED, 0) + 1).apply()
        }
    }

    fun trimmedCount(context: Context): Int = prefs(context).getInt(KEY_TRIMMED, 0)

    fun addTrimmed(context: Context, count: Int) {
        if (count <= 0) {
            return
        }
        synchronized(lock) {
            val p = prefs(context)
            p.edit().putInt(KEY_TRIMMED, p.getInt(KEY_TRIMMED, 0) + count).apply()
        }
    }

    // ----------------------------------------------------------------- usage
    /**
     * Record that a launchable user app came to the foreground. The package
     * name never leaves on-device storage.
     */
    fun noteAppUsed(context: Context, packageName: String, at: Long = System.currentTimeMillis()) {
        val clean = packageName.trim()
        if (clean.isEmpty() || clean.length > 200 || clean.contains(' ')) {
            return
        }
        synchronized(lock) {
            val map = readUsage(prefs(context))
            val cutoff = at - USAGE_RETENTION_MS
            val stale = ArrayList<String>()
            val keys = map.keys()
            while (keys.hasNext()) {
                val key = keys.next()
                val stamp = map.optLong(key, 0L)
                if (stamp <= 0L || stamp < cutoff) {
                    stale.add(key)
                }
            }
            for (key in stale) {
                map.remove(key)
            }
            map.put(clean, at)
            if (map.length() > MAX_USAGE_ENTRIES) {
                val entries = ArrayList<Pair<String, Long>>(map.length())
                val all = map.keys()
                while (all.hasNext()) {
                    val key = all.next()
                    entries.add(key to map.optLong(key, 0L))
                }
                entries.sortBy { it.second }
                val removeCount = entries.size - MAX_USAGE_ENTRIES
                for (i in 0 until removeCount) {
                    map.remove(entries[i].first)
                }
            }
            prefs(context).edit().putString(KEY_USAGE, map.toString()).apply()
        }
    }

    fun isRecent(
        context: Context,
        packageName: String,
        now: Long = System.currentTimeMillis(),
        windowMs: Long = UsagePolicy.WINDOW_MS,
    ): Boolean {
        val map = readUsage(prefs(context))
        return UsagePolicy.isRecent(map.optLong(packageName, 0L), now, windowMs)
    }

    fun recentPackages(
        context: Context,
        windowMs: Long = UsagePolicy.WINDOW_MS,
        now: Long = System.currentTimeMillis(),
    ): Set<String> {
        if (windowMs <= 0L) {
            return emptySet()
        }
        val map = readUsage(prefs(context))
        val out = HashSet<String>()
        val keys = map.keys()
        while (keys.hasNext()) {
            val key = keys.next()
            if (UsagePolicy.isRecent(map.optLong(key, 0L), now, windowMs)) {
                out.add(key)
            }
        }
        return out
    }

    private fun readUsage(p: SharedPreferences): JSONObject {
        val raw = p.getString(KEY_USAGE, null) ?: return JSONObject()
        return try {
            JSONObject(raw)
        } catch (_: Throwable) {
            JSONObject()
        }
    }

    // -------------------------------------------------------- auto-start state
    fun isAutoSuppressed(context: Context): Boolean =
        prefs(context).getBoolean(KEY_AUTO_SUPPRESSED, false)

    fun setAutoSuppressed(context: Context, suppressed: Boolean) {
        synchronized(lock) {
            prefs(context).edit().putBoolean(KEY_AUTO_SUPPRESSED, suppressed).apply()
        }
    }

    // ------------------------------------------------------------ watcher health
    fun watcherLastTick(context: Context): Long =
        prefs(context).getLong(KEY_WATCHER_TICK, 0L)

    fun noteWatcherTick(context: Context, at: Long = System.currentTimeMillis()) {
        synchronized(lock) {
            prefs(context).edit().putLong(KEY_WATCHER_TICK, at).apply()
        }
    }

    /** Set by Delete my data so the watcher stays off until re-armed. */
    fun isWatcherPaused(context: Context): Boolean =
        prefs(context).getBoolean(KEY_WATCHER_PAUSED, false)

    fun setWatcherPaused(context: Context, paused: Boolean) {
        synchronized(lock) {
            prefs(context).edit().putBoolean(KEY_WATCHER_PAUSED, paused).apply()
        }
    }

    // ------------------------------------------------ optional strict mode
    /** Safe mode is the default: false means app launches are never intercepted. */
    fun isStrictModeEnabled(context: Context): Boolean =
        prefs(context).getBoolean(KEY_STRICT_MODE, false)

    fun setStrictModeEnabled(context: Context, enabled: Boolean) {
        synchronized(lock) {
            val editor = prefs(context).edit().putBoolean(KEY_STRICT_MODE, enabled)
            if (!enabled) {
                editor.putLong(KEY_BLOCKER_PAUSED_UNTIL, 0L)
            }
            editor.apply()
        }
    }

    fun blockerPausedUntil(context: Context): Long =
        prefs(context).getLong(KEY_BLOCKER_PAUSED_UNTIL, 0L)

    fun setBlockerPausedUntil(context: Context, until: Long) {
        synchronized(lock) {
            prefs(context)
                .edit()
                .putLong(KEY_BLOCKER_PAUSED_UNTIL, until.coerceAtLeast(0L))
                .apply()
        }
    }

    fun isBlockerPaused(context: Context, now: Long = System.currentTimeMillis()): Boolean =
        StrictModePolicy.isPaused(blockerPausedUntil(context), now)

    // --------------------------------------------------------- crash opt-in
    fun crashReportsOptIn(context: Context): Boolean =
        prefs(context).getBoolean(KEY_CRASH_OPT_IN, false)

    fun setCrashReportsOptIn(context: Context, enabled: Boolean) {
        synchronized(lock) {
            prefs(context).edit().putBoolean(KEY_CRASH_OPT_IN, enabled).apply()
        }
    }

    // ------------------------------------------------------------- licensing
    fun licenseEntitlement(context: Context): String =
        prefs(context).getString(KEY_LICENSE, "").orEmpty()

    fun setLicenseEntitlement(context: Context, token: String) {
        synchronized(lock) {
            prefs(context).edit().putString(KEY_LICENSE, token.trim().take(2048)).apply()
        }
    }

    fun clearLicenseEntitlement(context: Context) {
        synchronized(lock) {
            prefs(context).edit().remove(KEY_LICENSE).apply()
        }
    }

    // ---------------------------------------------------------------- trial
    /**
     * Epoch ms when this install's 30-day free trial began. The first call
     * starts it; every later call returns the same timestamp. Kept across
     * Delete my data so clearing data cannot reset the trial.
     */
    fun trialStartedAt(
        context: Context,
        now: Long = System.currentTimeMillis(),
    ): Long {
        synchronized(lock) {
            val p = prefs(context)
            val existing = p.getLong(KEY_TRIAL_STARTED, 0L)
            if (existing > 0L) {
                return existing
            }
            p.edit().putLong(KEY_TRIAL_STARTED, now).commit()
            return now
        }
    }

    // --------------------------------------------------- activation ad flag
    /**
     * Set when Power Mode starts automatically at 30%. The auto-launched
     * activity (or, if Android blocks background launches, the next manual
     * open) shows the fullscreen ad first and clears the flag.
     */
    fun pendingActivationAd(context: Context): Boolean =
        prefs(context).getBoolean(KEY_PENDING_ACTIVATION_AD, false)

    fun setPendingActivationAd(context: Context, pending: Boolean) {
        synchronized(lock) {
            prefs(context).edit().putBoolean(KEY_PENDING_ACTIVATION_AD, pending).apply()
        }
    }

    // ------------------------------------------------------------- settings
    fun saveSnapshot(context: Context, snapshot: SettingsSnapshot) {
        val json = JSONObject()
            .put("brightness", snapshot.brightness)
            .put("mode", snapshot.brightnessMode)
            .put("timeout", snapshot.timeout)
        synchronized(lock) {
            prefs(context).edit().putString(KEY_SNAPSHOT, json.toString()).apply()
        }
    }

    fun snapshot(context: Context): SettingsSnapshot? {
        val raw = prefs(context).getString(KEY_SNAPSHOT, null) ?: return null
        return try {
            val json = JSONObject(raw)
            SettingsSnapshot(
                brightness = json.getInt("brightness"),
                brightnessMode = json.getInt("mode"),
                timeout = json.getInt("timeout"),
            )
        } catch (_: Throwable) {
            null
        }
    }

    fun clearSnapshot(context: Context) {
        synchronized(lock) {
            prefs(context).edit().remove(KEY_SNAPSHOT).apply()
        }
    }

    fun addSample(context: Context, level: Int, charging: Boolean) {
        synchronized(lock) {
            val p = prefs(context)
            val array = readSamples(p)
            val now = System.currentTimeMillis()
            val last = if (array.length() > 0) array.optJSONObject(array.length() - 1) else null
            if (last != null && now - last.optLong("at", 0L) < 30_000L) {
                return
            }
            val sample = JSONObject()
                .put("id", UUID.randomUUID().toString())
                .put("at", now)
                .put("level", level.coerceIn(0, 100))
                .put("charging", charging)
            array.put(sample)
            while (array.length() > MAX_SAMPLES) {
                array.remove(0)
            }
            p.edit().putString(KEY_SAMPLES, array.toString()).apply()
        }
    }

    fun samples(context: Context): List<BatterySample> {
        val array = readSamples(prefs(context))
        val out = ArrayList<BatterySample>(array.length())
        for (i in 0 until array.length()) {
            val item = array.optJSONObject(i) ?: continue
            val id = item.optString("id")
            if (id.isEmpty()) {
                continue
            }
            out.add(
                BatterySample(
                    id = id,
                    at = item.optLong("at"),
                    level = item.optInt("level").coerceIn(0, 100),
                    charging = item.optBoolean("charging"),
                ),
            )
        }
        return out
    }

    fun clearSamples(context: Context) {
        synchronized(lock) {
            prefs(context).edit().remove(KEY_SAMPLES).apply()
        }
    }

    /**
     * Removes every stored app value: recent-use map, session, settings
     * snapshot, battery samples, diagnostics, crash records and watcher
     * state. Callers stop the watcher and restore settings first.
     * The purchase entitlement is kept: it is proof of payment, not
     * personal data, and losing it on "Delete my data" would be unfair.
     * The trial start timestamp is also kept so deleting data cannot be used
     * to reset the 30-day free trial.
     */
    fun wipeAll(context: Context) {
        synchronized(lock) {
            val p = prefs(context)
            val entitlement = p.getString(KEY_LICENSE, null)
            val trialStarted = p.getLong(KEY_TRIAL_STARTED, 0L)
            val editor = p.edit().clear()
            if (!entitlement.isNullOrEmpty()) {
                editor.putString(KEY_LICENSE, entitlement)
            }
            if (trialStarted > 0L) {
                editor.putLong(KEY_TRIAL_STARTED, trialStarted)
            }
            editor.commit()
        }
    }

    private fun readSamples(p: SharedPreferences): JSONArray {
        val raw = p.getString(KEY_SAMPLES, null) ?: return JSONArray()
        return try {
            JSONArray(raw)
        } catch (_: Throwable) {
            JSONArray()
        }
    }
}
