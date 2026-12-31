package com.optimizer.power

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Pure JVM tests for the v8 auto-start threshold and recent-use window.
 * Run with: ./gradlew testDebugUnitTest
 */
class AutoStartPolicyTest {
    private fun eval(
        level: Int,
        charging: Boolean = false,
        suppressed: Boolean = false,
        active: Boolean = false,
    ) = AutoStartPolicy.evaluate(
        AutoStartInput(
            active = active,
            batteryLevel = level,
            charging = charging,
            suppressed = suppressed,
        ),
    )

    @Test
    fun doesNotStartAboveThirty() {
        val decision = eval(31)
        assertFalse(decision.startSession)
        assertFalse(decision.nextSuppressed)
    }

    @Test
    fun startsExactlyAtThirty() {
        val decision = eval(30)
        assertTrue(decision.startSession)
        assertFalse(decision.nextSuppressed)
    }

    @Test
    fun neverStartsAtFirstReadingBelowThirty() {
        assertFalse(eval(29).startSession)
        assertFalse(eval(28).startSession)
        assertFalse(eval(27).startSession)
        assertFalse(eval(0).startSession)
    }

    @Test
    fun waitsBelowThirtyThenStartsWhenItReachesThirty() {
        val below = eval(28)
        assertFalse(below.startSession)
        assertFalse(below.nextSuppressed)

        val charged = eval(30)
        assertTrue(charged.startSession)
        assertFalse(charged.nextSuppressed)
    }

    @Test
    fun waitsWhileChargingAtThirty() {
        val decision = eval(30, charging = true)
        assertFalse(decision.startSession)
        assertFalse(decision.nextSuppressed)
    }

    @Test
    fun startsAfterUnpluggingAtThirty() {
        val charging = eval(30, charging = true)
        assertFalse(charging.startSession)
        val unplugged = eval(30, charging = false)
        assertTrue(unplugged.startSession)
    }

    @Test
    fun neverStartsWhileAlreadyActive() {
        val decision = eval(30, active = true)
        assertFalse(decision.startSession)
    }

    @Test
    fun manualEndAtThirtySuppressesRestart() {
        val decision = eval(30, suppressed = true)
        assertFalse(decision.startSession)
        assertTrue(decision.nextSuppressed)
    }

    @Test
    fun manualEndBelowThirtyStaysSuppressedUntilCharged() {
        val below = eval(22, suppressed = true)
        assertFalse(below.startSession)
        assertTrue(below.nextSuppressed)
        assertFalse(below.clearSuppression)

        val stillBelow = eval(30, suppressed = true)
        assertFalse(stillBelow.startSession)
        assertTrue(stillBelow.nextSuppressed)
    }

    @Test
    fun suppressionClearsOnlyOnceAboveThirty() {
        val above = eval(31, suppressed = true)
        assertFalse(above.startSession)
        assertFalse(above.nextSuppressed)
        assertTrue(above.clearSuppression)

        val rearmed = eval(30, suppressed = false)
        assertTrue(rearmed.startSession)
    }

    @Test
    fun activeSessionClearsSuppressionAboveThirty() {
        val decision = eval(35, suppressed = true, active = true)
        assertFalse(decision.startSession)
        assertTrue(decision.clearSuppression)
        assertFalse(decision.nextSuppressed)
    }

    @Test
    fun recentWindowIsThirtyMinutes() {
        val now = 10_000_000L
        val window = UsagePolicy.WINDOW_MS
        assertTrue(UsagePolicy.isRecent(now - 29 * 60_000L, now))
        assertTrue(UsagePolicy.isRecent(now - 30 * 60_000L, now))
        assertFalse(UsagePolicy.isRecent(now - 30 * 60_000L - 1, now))
        assertFalse(UsagePolicy.isRecent(0L, now))
    }

    @Test
    fun recentWindowRejectsZeroWindow() {
        val now = 10_000_000L
        assertFalse(UsagePolicy.isRecent(now - 1, now, 0L))
        assertEquals(30 * 60_000L, UsagePolicy.WINDOW_MS)
    }
}
