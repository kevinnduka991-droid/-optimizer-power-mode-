package com.optimizer.blocker

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class StrictModePolicyTest {
    @Test
    fun safeModeNeverGovernsAppLaunches() {
        assertFalse(
            StrictModePolicy.shouldGovern(
                active = true,
                strictEnabled = false,
                pausedUntil = 0L,
                now = 1_000L,
            ),
        )
    }

    @Test
    fun inactiveSessionNeverGoverns() {
        assertFalse(
            StrictModePolicy.shouldGovern(
                active = false,
                strictEnabled = true,
                pausedUntil = 0L,
                now = 1_000L,
            ),
        )
    }

    @Test
    fun activeStrictModeGovernsWhenNotPaused() {
        assertTrue(
            StrictModePolicy.shouldGovern(
                active = true,
                strictEnabled = true,
                pausedUntil = 0L,
                now = 1_000L,
            ),
        )
    }

    @Test
    fun activePauseSuppressesPromptsUntilItExpires() {
        val pausedUntil = StrictModePolicy.pauseUntil(now = 1_000L)
        assertTrue(StrictModePolicy.isPaused(pausedUntil, now = 1_001L))
        assertFalse(
            StrictModePolicy.shouldGovern(
                active = true,
                strictEnabled = true,
                pausedUntil = pausedUntil,
                now = 1_001L,
            ),
        )
        // At the exact expiry timestamp prompts resume.
        assertFalse(StrictModePolicy.isPaused(pausedUntil, now = pausedUntil))
        assertTrue(
            StrictModePolicy.shouldGovern(
                active = true,
                strictEnabled = true,
                pausedUntil = pausedUntil,
                now = pausedUntil,
            ),
        )
    }

    @Test
    fun defaultPauseIsThirtyMinutes() {
        assertEquals(
            1_000L + 30 * 60_000L,
            StrictModePolicy.pauseUntil(now = 1_000L),
        )
    }

    @Test
    fun zeroOrNegativeMinutesResumeImmediately() {
        assertEquals(0L, StrictModePolicy.pauseUntil(now = 1_000L, minutes = 0))
        assertEquals(0L, StrictModePolicy.pauseUntil(now = 1_000L, minutes = -5))
    }

    @Test
    fun pauseIsCappedAtOneDay() {
        assertEquals(
            1_000L + StrictModePolicy.MAX_PAUSE_MINUTES * 60_000L,
            StrictModePolicy.pauseUntil(now = 1_000L, minutes = 999_999),
        )
    }
}
