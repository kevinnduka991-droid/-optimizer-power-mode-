package com.optimizer.blocker

/**
 * Pure rules for optional Strict app blocking and temporary prompt pauses.
 *
 * Safe mode is the default: when Strict mode is off, Power Mode never
 * intercepts or blocks app launches. Strict mode is opt-in, can be paused
 * temporarily (30 minutes by default), and resumes when the pause expires.
 */
object StrictModePolicy {
    const val DEFAULT_PAUSE_MINUTES = 30
    const val MAX_PAUSE_MINUTES = 24 * 60

    fun isPaused(pausedUntil: Long, now: Long): Boolean =
        pausedUntil > 0L && pausedUntil > now

    fun shouldGovern(
        active: Boolean,
        strictEnabled: Boolean,
        pausedUntil: Long,
        now: Long,
    ): Boolean =
        active && strictEnabled && !isPaused(pausedUntil, now)

    fun pauseUntil(now: Long, minutes: Int = DEFAULT_PAUSE_MINUTES): Long {
        if (minutes <= 0) {
            return 0L
        }
        val safe = minutes.coerceAtMost(MAX_PAUSE_MINUTES)
        return now + safe * 60_000L
    }
}
