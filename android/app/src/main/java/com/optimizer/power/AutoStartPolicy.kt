package com.optimizer.power

data class AutoStartInput(
    val active: Boolean,
    val batteryLevel: Int,
    val charging: Boolean,
    /** True after a manual End at or below the threshold, until charged above it. */
    val suppressed: Boolean,
)

data class AutoStartDecision(
    val startSession: Boolean,
    val nextSuppressed: Boolean,
    val clearSuppression: Boolean,
)

/**
 * Pure auto-start rule. Android-free so the edge cases can be unit tested.
 *
 * Power Mode starts itself only when the battery reaches exactly 30% while
 * unplugged, no session is active and the user has not paused auto-start by
 * ending a session at or below 30%. Levels above 30 never start. Levels below
 * 30 also never start a session (for example a fresh install, an app update
 * or a watcher restart while the battery is already at 28%): the watcher waits
 * for the battery to reach 30% again. Suppression clears once the battery is
 * above 30%.
 */
object AutoStartPolicy {
    const val LEVEL = 30

    fun evaluate(input: AutoStartInput): AutoStartDecision {
        val level = input.batteryLevel.coerceIn(0, 100)
        if (level > LEVEL) {
            return AutoStartDecision(
                startSession = false,
                nextSuppressed = false,
                clearSuppression = input.suppressed,
            )
        }
        val suppressed = input.suppressed
        if (input.active || input.charging || suppressed || level < LEVEL) {
            return AutoStartDecision(
                startSession = false,
                nextSuppressed = suppressed,
                clearSuppression = false,
            )
        }
        return AutoStartDecision(
            startSession = true,
            nextSuppressed = false,
            clearSuppression = false,
        )
    }
}

/** Pure recent-use window check. */
object UsagePolicy {
    const val WINDOW_MINUTES = 30
    const val WINDOW_MS = WINDOW_MINUTES * 60_000L

    fun isRecent(lastUsedAt: Long, now: Long, windowMs: Long = WINDOW_MS): Boolean {
        if (lastUsedAt <= 0L || windowMs <= 0L) {
            return false
        }
        return lastUsedAt >= now - windowMs
    }
}
