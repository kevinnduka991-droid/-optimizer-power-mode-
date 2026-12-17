package com.optimizer

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

data class SessionState(
    val startedAt: Long,
    val startLevel: Int,
    val targetMinutes: Int,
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
 * All on-device state. The allowed app list lives here and nowhere else:
 * it is never uploaded, logged or written into diagnostics.
 */
object Store {
    private const val FILE = "optimizer_state"
    private const val KEY_WHITELIST = "whitelist"
    private const val KEY_ACTIVE = "session_active"
    private const val KEY_STARTED = "session_started"
    private const val KEY_START_LEVEL = "session_start_level"
    private const val KEY_TARGET = "session_target"
    private const val KEY_BLOCKED = "blocked_count"
    private const val KEY_TRIMMED = "trimmed_count"
    private const val KEY_SNAPSHOT = "settings_snapshot"
    private const val KEY_SAMPLES = "samples"
    private const val MAX_SAMPLES = 500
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
        )
    }

    fun startSession(context: Context, startLevel: Int, targetMinutes: Int) {
        synchronized(lock) {
            prefs(context).edit()
                .putBoolean(KEY_ACTIVE, true)
                .putLong(KEY_STARTED, System.currentTimeMillis())
                .putInt(KEY_START_LEVEL, startLevel.coerceIn(0, 100))
                .putInt(KEY_TARGET, targetMinutes.coerceIn(1, 720))
                .putInt(KEY_BLOCKED, 0)
                .putInt(KEY_TRIMMED, 0)
                .remove(KEY_SAMPLES)
                .apply()
        }
    }

    fun endSession(context: Context) {
        synchronized(lock) {
            prefs(context).edit().putBoolean(KEY_ACTIVE, false).apply()
        }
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

    fun whitelist(context: Context): Set<String> {
        val stored = prefs(context).getStringSet(KEY_WHITELIST, emptySet()) ?: emptySet()
        return stored.filter { it.isNotBlank() }.take(6).toSet()
    }

    fun setWhitelist(context: Context, packages: Collection<String>) {
        val clean = packages.asSequence()
            .map { it.trim() }
            .filter { it.isNotEmpty() && it.length <= 200 && !it.contains(' ') }
            .distinct()
            .take(6)
            .toSet()
        synchronized(lock) {
            prefs(context).edit().putStringSet(KEY_WHITELIST, clean).apply()
        }
    }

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

    private fun readSamples(p: SharedPreferences): JSONArray {
        val raw = p.getString(KEY_SAMPLES, null) ?: return JSONArray()
        return try {
            JSONArray(raw)
        } catch (_: Throwable) {
            JSONArray()
        }
    }
}
