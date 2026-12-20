package com.optimizer.power

/**
 * Pure session-runtime clock.
 *
 * Power Mode pauses power control while the phone is charging, so charging
 * time must never be reported as battery runtime on the active screen or
 * summary card. Time is accrued from persisted timestamps; the clock only
 * advances across an interval that began on battery.
 */
object SessionClock {
    fun advance(
        accumulatedMs: Long,
        lastAt: Long,
        wasCharging: Boolean,
        now: Long,
        charging: Boolean,
    ): Long {
        val safeAccumulated = accumulatedMs.coerceAtLeast(0L)
        if (wasCharging || lastAt <= 0L || now <= lastAt) {
            return safeAccumulated
        }
        // The interval before `now` was on battery if the previous reading was
        // unplugged. `charging` describes the new reading, so future intervals
        // are skipped until the charger is removed again.
        return safeAccumulated + (now - lastAt)
    }

    fun minutes(elapsedMs: Long): Int =
        (elapsedMs.coerceAtLeast(0L) / 60_000L).toInt()
}
