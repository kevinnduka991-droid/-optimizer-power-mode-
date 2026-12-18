package com.optimizer.power

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * These run on the JVM: ./gradlew test
 * The policy has no Android imports, which is the point.
 */
class PowerPolicyTest {
    @Test
    fun chargingPausesControl() {
        val decision = PowerPolicy.decide(
            PolicyInput(
                batteryLevel = 12,
                startLevel = 80,
                elapsedMinutes = 180,
                charging = true,
            ),
        )
        assertEquals(PowerLevel.FULL, decision.level)
        assertEquals(255, decision.brightness)
        assertFalse(decision.trimBackground)
        assertTrue(decision.reason.contains("charging"))
    }

    @Test
    fun veryLowBatteryIsCritical() {
        val decision = PowerPolicy.decide(
            PolicyInput(batteryLevel = 7, startLevel = 90, elapsedMinutes = 120),
        )
        assertEquals(PowerLevel.CRITICAL, decision.level)
        assertTrue(decision.trimBackground)
    }

    @Test
    fun lowBatteryIsAtLeastSaver() {
        val decision = PowerPolicy.decide(
            PolicyInput(batteryLevel = 18, startLevel = 90, elapsedMinutes = 60),
        )
        assertTrue(
            decision.level == PowerLevel.SAVER ||
                decision.level == PowerLevel.CRITICAL,
        )
        assertTrue(decision.trimBackground)
    }

    @Test
    fun healthyBatteryWithTimeToSpareIsFull() {
        // 3% lost over an hour: slow drain, plenty of projected time left.
        val decision = PowerPolicy.decide(
            PolicyInput(batteryLevel = 92, startLevel = 95, elapsedMinutes = 60),
        )
        assertEquals(PowerLevel.FULL, decision.level)
        assertFalse(decision.trimBackground)
    }

    @Test
    fun fastDrainTriggersSaverEvenAboveTwentyPercent() {
        // 60% lost in 60 minutes: projected ~25 minutes at 25%.
        val decision = PowerPolicy.decide(
            PolicyInput(batteryLevel = 25, startLevel = 85, elapsedMinutes = 60),
        )
        assertEquals(PowerLevel.CRITICAL, decision.level)
    }

    @Test
    fun targetPressureTriggersSaver() {
        // 40% lost in 120 minutes, 40% left => ~120m projected, target 180m left.
        val decision = PowerPolicy.decide(
            PolicyInput(batteryLevel = 40, startLevel = 80, elapsedMinutes = 120),
        )
        assertEquals(PowerLevel.SAVER, decision.level)
    }

    @Test
    fun brightnessIsMonotonicAcrossLevels() {
        val critical = PowerPolicy.decide(
            PolicyInput(batteryLevel = 6, startLevel = 80, elapsedMinutes = 60),
        )
        val saver = PowerPolicy.decide(
            // Low battery, but slow drain so it lands in SAVER (not CRITICAL).
            PolicyInput(batteryLevel = 19, startLevel = 20, elapsedMinutes = 60),
        )
        val balanced = PowerPolicy.decide(
            // Mid battery, slow drain, plenty of projected time.
            PolicyInput(batteryLevel = 40, startLevel = 42, elapsedMinutes = 60),
        )
        val full = PowerPolicy.decide(
            // Healthy battery, slow drain, well ahead of target.
            PolicyInput(batteryLevel = 80, startLevel = 82, elapsedMinutes = 60),
        )
        assertEquals(PowerLevel.CRITICAL, critical.level)
        assertEquals(PowerLevel.SAVER, saver.level)
        assertEquals(PowerLevel.BALANCED, balanced.level)
        assertEquals(PowerLevel.FULL, full.level)
        assertTrue(critical.brightness < saver.brightness)
        assertTrue(saver.brightness < balanced.brightness)
        assertTrue(balanced.brightness < full.brightness)
    }

    @Test
    fun timeoutsAreMonotonicAcrossLevels() {
        val critical = PowerPolicy.decide(
            PolicyInput(batteryLevel = 6, startLevel = 80, elapsedMinutes = 60),
        )
        val saver = PowerPolicy.decide(
            // Low battery, but slow drain so it lands in SAVER (not CRITICAL).
            PolicyInput(batteryLevel = 19, startLevel = 20, elapsedMinutes = 60),
        )
        val balanced = PowerPolicy.decide(
            // Mid battery, slow drain, plenty of projected time.
            PolicyInput(batteryLevel = 40, startLevel = 42, elapsedMinutes = 60),
        )
        val full = PowerPolicy.decide(
            // Healthy battery, slow drain, well ahead of target.
            PolicyInput(batteryLevel = 80, startLevel = 82, elapsedMinutes = 60),
        )
        assertEquals(PowerLevel.CRITICAL, critical.level)
        assertEquals(PowerLevel.SAVER, saver.level)
        assertEquals(PowerLevel.BALANCED, balanced.level)
        assertEquals(PowerLevel.FULL, full.level)
        assertTrue(critical.screenTimeoutMs < saver.screenTimeoutMs)
        assertTrue(saver.screenTimeoutMs < balanced.screenTimeoutMs)
        assertTrue(balanced.screenTimeoutMs < full.screenTimeoutMs)
    }

    @Test
    fun estimateUsesObservedDrain() {
        // 20 percent lost over 100 minutes => 1%/5m. 40% left => 200m.
        val estimate = PowerPolicy.estimateRemainingMinutes(
            PolicyInput(batteryLevel = 40, startLevel = 60, elapsedMinutes = 100),
        )
        assertTrue(estimate in 190..210)
    }

    @Test
    fun estimateIsClampedAndSafeAtZero() {
        val estimate = PowerPolicy.estimateRemainingMinutes(
            PolicyInput(batteryLevel = 0, startLevel = 0, elapsedMinutes = 0),
        )
        assertEquals(0, estimate)
    }

    @Test
    fun elapsedBeyondTargetNeverProducesNegativePressure() {
        val decision = PowerPolicy.decide(
            PolicyInput(batteryLevel = 90, startLevel = 100, elapsedMinutes = 900),
        )
        assertEquals(PowerLevel.FULL, decision.level)
    }

    @Test
    fun outOfRangeInputsAreClamped() {
        val decision = PowerPolicy.decide(
            PolicyInput(batteryLevel = 250, startLevel = -20, elapsedMinutes = -5),
        )
        assertTrue(decision.brightness in 0..255)
        assertTrue(decision.screenTimeoutMs > 0)
    }

    @Test
    fun effectiveBrightnessNeverGoesBrighterThanTheOriginal() {
        assertEquals(59, PowerPolicy.effectiveBrightness(59, 135))
        assertEquals(59, PowerPolicy.effectiveBrightness(59, 255))
        assertEquals(80, PowerPolicy.effectiveBrightness(200, 80))
        assertEquals(10, PowerPolicy.effectiveBrightness(1, 80))
        assertEquals(255, PowerPolicy.effectiveBrightness(300, 400))
    }

    @Test
    fun effectiveTimeoutNeverGoesLongerThanTheOriginal() {
        assertEquals(15_000, PowerPolicy.effectiveTimeoutMs(15_000, 30_000))
        assertEquals(15_000, PowerPolicy.effectiveTimeoutMs(15_000, 60_000))
        assertEquals(15_000, PowerPolicy.effectiveTimeoutMs(60_000, 15_000))
        assertEquals(8_000, PowerPolicy.effectiveTimeoutMs(5_000, 60_000))
        assertEquals(60_000, PowerPolicy.effectiveTimeoutMs(9_999_999, 60_000))
        assertEquals(8_000, PowerPolicy.effectiveTimeoutMs(9_999_999, 1_000))
    }
}
