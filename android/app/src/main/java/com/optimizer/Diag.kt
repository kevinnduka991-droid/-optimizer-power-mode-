package com.optimizer

import android.content.Context
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

data class DiagEntry(
    val id: String,
    val at: Long,
    val event: String,
    val count: Int,
)

data class CrashRecord(
    val id: String,
    val at: Long,
    val kind: String,
    val message: String,
    val stack: String,
)

/**
 * Diagnostic log. Deliberately limited to event names and counts. It is not
 * possible to pass an app package name through this class by design: callers
 * only supply short event codes.
 */
object Diag {
    private const val FILE = "optimizer_state"
    private const val KEY = "diagnostic_log"
    private const val MAX = 200
    @PublishedApi
    internal const val TAG = "Optimizer"
    private val lock = Any()

    fun record(context: Context, event: String, count: Int = 1) {
        val safeEvent = event.trim().take(80)
        if (safeEvent.isEmpty()) {
            return
        }
        val safeCount = count.coerceAtLeast(0)
        synchronized(lock) {
            try {
                val array = read(context)
                val now = System.currentTimeMillis()
                val last = if (array.length() > 0) {
                    array.optJSONObject(array.length() - 1)
                } else {
                    null
                }
                if (
                    last != null &&
                    last.optString("event") == safeEvent &&
                    now - last.optLong("at") < 2_000L
                ) {
                    last.put("count", last.optInt("count", 1) + safeCount)
                    last.put("at", now)
                } else {
                    array.put(
                        JSONObject()
                            .put("id", UUID.randomUUID().toString())
                            .put("at", now)
                            .put("event", safeEvent)
                            .put("count", safeCount),
                    )
                }
                while (array.length() > MAX) {
                    array.remove(0)
                }
                prefs(context).edit().putString(KEY, array.toString()).apply()
            } catch (t: Throwable) {
                // Last resort: the log itself must never crash the app.
                Log.w(TAG, "diag_write_failed")
            }
        }
    }

    inline fun <T> guard(context: Context, event: String, block: () -> T): T? {
        return try {
            block()
        } catch (t: Throwable) {
            record(context, "${event}_failed")
            Log.w(TAG, "${event}_failed")
            null
        }
    }

    fun entries(context: Context): List<DiagEntry> {
        val array = read(context)
        val out = ArrayList<DiagEntry>(array.length())
        for (i in 0 until array.length()) {
            val item = array.optJSONObject(i) ?: continue
            val id = item.optString("id")
            val event = item.optString("event")
            if (id.isEmpty() || event.isEmpty()) {
                continue
            }
            out.add(
                DiagEntry(
                    id = id,
                    at = item.optLong("at"),
                    event = event.take(80),
                    count = item.optInt("count", 1).coerceAtLeast(0),
                ),
            )
        }
        return out
    }

    private const val LAST_CRASH_KEY = "last_crash"
    private const val CRASHES_KEY = "crash_log"
    private const val MAX_CRASHES = 5

    fun recordCrash(context: Context, error: Throwable) {
        try {
            val now = System.currentTimeMillis()
            val kind = error.javaClass.simpleName.ifEmpty { "Throwable" }.take(80)
            val msg = (error.javaClass.name + ": " + (error.message ?: "")).take(300)
            val stack = Log.getStackTraceString(error).take(4000)
            val entry = JSONObject()
                .put("id", UUID.randomUUID().toString())
                .put("at", now)
                .put("kind", kind)
                .put("message", msg)
                .put("stack", stack)
            val ring = readCrashes(context)
            ring.put(entry)
            while (ring.length() > MAX_CRASHES) {
                ring.remove(0)
            }
            val payload = JSONObject()
                .put("at", now)
                .put("message", msg)
                .put("stack", stack)
                .toString()
            // Commit synchronously: the process is about to die when this
            // runs from an uncaught-exception handler.
            prefs(context).edit()
                .putString(CRASHES_KEY, ring.toString())
                .putString(LAST_CRASH_KEY, payload)
                .commit()
            // Upload-eligible diagnostic events are only recorded after the
            // user opts in. The full crash text always stays on the phone.
            if (Store.crashReportsOptIn(context)) {
                record(context, "crash:${kind.lowercase()}")
            }
        } catch (_: Throwable) {
        }
    }

    fun crashes(context: Context): List<CrashRecord> {
        val ring = readCrashes(context)
        val out = ArrayList<CrashRecord>(ring.length())
        for (i in 0 until ring.length()) {
            val item = ring.optJSONObject(i) ?: continue
            out.add(
                CrashRecord(
                    id = item.optString("id").ifEmpty { UUID.randomUUID().toString() },
                    at = item.optLong("at"),
                    kind = item.optString("kind").take(80),
                    message = item.optString("message").take(300),
                    stack = item.optString("stack").take(4000),
                ),
            )
        }
        return out
    }

    fun clearCrashes(context: Context) {
        try {
            prefs(context).edit().remove(CRASHES_KEY).remove(LAST_CRASH_KEY).apply()
        } catch (_: Throwable) {
        }
    }

    private fun readCrashes(context: Context): JSONArray {
        val raw = prefs(context).getString(CRASHES_KEY, null) ?: return JSONArray()
        return try {
            JSONArray(raw)
        } catch (_: Throwable) {
            JSONArray()
        }
    }

    fun lastCrash(context: Context): String? {
        return try {
            prefs(context).getString(LAST_CRASH_KEY, null)
        } catch (_: Throwable) {
            null
        }
    }

    fun clearLastCrash(context: Context) {
        try {
            prefs(context).edit().remove(LAST_CRASH_KEY).apply()
        } catch (_: Throwable) {
        }
    }

    fun clear(context: Context) {
        synchronized(lock) {
            prefs(context).edit().remove(KEY).remove(LAST_CRASH_KEY).apply()
        }
    }

    private fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    private fun read(context: Context): JSONArray {
        val raw = prefs(context).getString(KEY, null) ?: return JSONArray()
        return try {
            JSONArray(raw)
        } catch (_: Throwable) {
            JSONArray()
        }
    }
}
