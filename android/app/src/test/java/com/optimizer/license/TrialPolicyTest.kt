package com.optimizer.license

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TrialPolicyTest {
    private val day = TrialPolicy.DAY_MS
    private val start = 1_800_000_000_000L

    @Test
    fun freshLaunchHasThirtyDaysLeft() {
        val status = TrialPolicy.status(start, start)
        assertTrue(status.active)
        assertFalse(status.expired)
        assertEquals(30, status.daysLeft)
        assertEquals(start + 30 * day, status.endsAt)
    }

    @Test
    fun trialEndsAfterExactlyThirtyDays() {
        val justBefore = TrialPolicy.status(start, start + 30 * day - 1L)
        assertTrue(justBefore.active)
        assertEquals(1, justBefore.daysLeft)

        val atEnd = TrialPolicy.status(start, start + 30 * day)
        assertFalse(atEnd.active)
        assertTrue(atEnd.expired)
        assertEquals(0, atEnd.daysLeft)
    }

    @Test
    fun expiredLongAfterwardsStaysExpired() {
        val status = TrialPolicy.status(start, start + 90 * day)
        assertFalse(status.active)
        assertTrue(status.expired)
        assertEquals(0, status.daysLeft)
    }

    @Test
    fun remainingTimeRoundsUpToWholeDays() {
        // 1 hour left still counts as 1 day left.
        val oneHourLeft = TrialPolicy.status(start, start + 30 * day - 60L * 60L * 1000L)
        assertTrue(oneHourLeft.active)
        assertEquals(1, oneHourLeft.daysLeft)
        // 1 hour past the first day = 29 days left.
        val afterOneDay = TrialPolicy.status(start, start + day + 60L * 60L * 1000L)
        assertEquals(29, afterOneDay.daysLeft)
    }

    @Test
    fun missingStartFallsBackToNowAndCapsAtThirtyDays() {
        val fresh = TrialPolicy.status(0L, start)
        assertEquals(start, fresh.startedAt)
        assertEquals(30, fresh.daysLeft)

        // A clock moved backwards can never report more than 30 days left.
        val rolledBack = TrialPolicy.status(start, start - 10 * day)
        assertTrue(rolledBack.active)
        assertEquals(30, rolledBack.daysLeft)
    }
}
