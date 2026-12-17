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
 * The threshold is 30%: Power Mode never starts above 30%. It starts at 30,
 * and also at 29 or lower if Android skipped a percent step or the phone
 * booted below 30, unless the user just ended a session (suppression) or the
 * charger is plugged in. Suppression clears once the battery is above 30.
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
        if (input.active || input.charging || suppressed) {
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
