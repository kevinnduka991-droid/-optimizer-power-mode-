package com.optimizer.license

/**
 * Pure 30-day free trial rules.
 *
 * The trial starts on first app launch and lasts 30 full days. It is
 * evaluated from the persisted start timestamp; no account or server is
 * involved, so clearing app data or uninstalling resets it. Release builds
 * do not offer a purchase yet, so once this expires the app stays locked on
 * the paywall until payments are opened.
 */
object TrialPolicy {
    const val TRIAL_DAYS = 30
    const val DAY_MS = 24L * 60L * 60L * 1000L
    const val TRIAL_MS = TRIAL_DAYS * DAY_MS

    data class Status(
        val active: Boolean,
        val expired: Boolean,
        val startedAt: Long,
        val endsAt: Long,
        val daysLeft: Int,
    )

    fun status(startedAt: Long, now: Long): Status {
        val start = if (startedAt > 0L) startedAt else now
        val endsAt = start + TRIAL_MS
        val remaining = endsAt - now
        val active = remaining > 0L
        val capped = remaining.coerceAtMost(TRIAL_MS)
        val daysLeft = if (active) {
            ((capped + DAY_MS - 1L) / DAY_MS).toInt().coerceIn(1, TRIAL_DAYS)
        } else {
            0
        }
        return Status(
            active = active,
            expired = !active,
            startedAt = start,
            endsAt = endsAt,
            daysLeft = daysLeft,
        )
    }
}
