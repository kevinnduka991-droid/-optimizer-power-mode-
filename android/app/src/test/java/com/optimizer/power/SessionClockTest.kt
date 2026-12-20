package com.optimizer.power

import org.junit.Assert.assertEquals
import org.junit.Test

class SessionClockTest {
    @Test
    fun countsUnpluggedTime() {
        val next = SessionClock.advance(
            accumulatedMs = 0L,
            lastAt = 1_000L,
            wasCharging = false,
            now = 61_000L,
            charging = false,
        )
        assertEquals(60_000L, next)
        assertEquals(1, SessionClock.minutes(next))
    }

    @Test
    fun skipsChargingInterval() {
        val next = SessionClock.advance(
            accumulatedMs = 10_000L,
            lastAt = 1_000L,
            wasCharging = true,
            now = 601_000L,
            charging = true,
        )
        assertEquals(10_000L, next)
    }

    @Test
    fun transitionFromChargingToBatteryAccruesOnlyAfterTransition() {
        val atTransition = SessionClock.advance(
            accumulatedMs = 10_000L,
            lastAt = 1_000L,
            wasCharging = true,
            now = 601_000L,
            charging = false,
        )
        assertEquals(10_000L, atTransition)
        val later = SessionClock.advance(
            accumulatedMs = atTransition,
            lastAt = 601_000L,
            wasCharging = false,
            now = 661_000L,
            charging = false,
        )
        assertEquals(70_000L, later)
    }

    @Test
    fun transitionToChargingCountsRunUpToPlugIn() {
        val next = SessionClock.advance(
            accumulatedMs = 0L,
            lastAt = 1_000L,
            wasCharging = false,
            now = 61_000L,
            charging = true,
        )
        assertEquals(60_000L, next)
    }

    @Test
    fun clockRollbackAndNegativeValuesNeverAddTime() {
        val rollback = SessionClock.advance(
            accumulatedMs = -50_000L,
            lastAt = 600_000L,
            wasCharging = false,
            now = 100_000L,
            charging = false,
        )
        assertEquals(0L, rollback)
        val missingStart = SessionClock.advance(
            accumulatedMs = 5_000L,
            lastAt = 0L,
            wasCharging = false,
            now = 100_000L,
            charging = false,
        )
        assertEquals(5_000L, missingStart)
        assertEquals(0, SessionClock.minutes(-1L))
    }

    @Test
    fun minutesTruncateInsteadOfRoundingUp() {
        assertEquals(0, SessionClock.minutes(59_999L))
        assertEquals(1, SessionClock.minutes(60_000L))
        assertEquals(11, SessionClock.minutes(11 * 60_000L + 45_000L))
    }
}
