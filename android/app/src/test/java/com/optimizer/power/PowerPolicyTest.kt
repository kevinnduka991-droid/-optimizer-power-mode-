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
    fun healthyBatteryStaysBalancedWhileDischarging() {
        // 3% lost over an hour: slow drain, plenty of projected time left.
        // Power Mode still keeps balanced control instead of relaxing to FULL.
        val decision = PowerPolicy.decide(
            PolicyInput(batteryLevel = 92, startLevel = 95, elapsedMinutes = 60),
        )
        assertEquals(PowerLevel.BALANCED, decision.level)
        assertEquals(200, decision.brightness)
        assertEquals(45_000, decision.screenTimeoutMs)
        assertFalse(decision.trimBackground)
        assertTrue(decision.reason.contains("balanced"))
    }

    @Test
    fun fullBatteryDoesNotRelaxToFullBrightness() {
        for (level in listOf(100, 95, 86, 81)) {
            val decision = PowerPolicy.decide(
                PolicyInput(
                    batteryLevel = level,
                    startLevel = (level + 1).coerceAtMost(100),
                    elapsedMinutes = 60,
                ),
            )
            assertEquals("level $level", PowerLevel.BALANCED, decision.level)
            assertEquals(200, decision.brightness)
        }
    }

    @Test
    fun saverStartsAtEightyPercentEvenWithSlowDrain() {
        // 5% lost over 60 minutes; projection is healthy (about 16 h) but the
        // battery is at 80%, so the policy conserves for extra runtime.
        val decision = PowerPolicy.decide(
            PolicyInput(batteryLevel = 80, startLevel = 85, elapsedMinutes = 60),
        )
        assertEquals(PowerLevel.SAVER, decision.level)
        assertEquals(135, decision.brightness)
        assertEquals(30_000, decision.screenTimeoutMs)
        assertTrue(decision.trimBackground)
        assertTrue(decision.reason.contains("extra runtime"))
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
    fun tenHourProgressionHoldsPowerControlThroughout() {
        // Start at 100% with slow drain: BALANCED, then SAVER at 80%, then
        // SAVER at 20%, then CRITICAL at 8% - never FULL on battery.
        val levels = listOf(100, 80, 50, 20, 8).map { level ->
            PowerPolicy.decide(
                PolicyInput(batteryLevel = level, startLevel = 100, elapsedMinutes = 600),
            )
        }
        assertEquals(
            listOf(
                PowerLevel.BALANCED,
                PowerLevel.SAVER,
                PowerLevel.SAVER,
                PowerLevel.SAVER,
                PowerLevel.CRITICAL,
            ),
            levels.map { it.level },
        )
        assertTrue(levels.all { it.level != PowerLevel.FULL })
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
            // High battery, slow drain, plenty of projected time.
            PolicyInput(batteryLevel = 90, startLevel = 92, elapsedMinutes = 60),
        )
        val full = PowerPolicy.decide(
            // FULL only while charging; power control is paused.
            PolicyInput(
                batteryLevel = 90,
                startLevel = 92,
                elapsedMinutes = 60,
                charging = true,
            ),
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
            // High battery, slow drain, plenty of projected time.
            PolicyInput(batteryLevel = 90, startLevel = 92, elapsedMinutes = 60),
        )
        val full = PowerPolicy.decide(
            PolicyInput(
                batteryLevel = 90,
                startLevel = 92,
                elapsedMinutes = 60,
                charging = true,
            ),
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
    fun elapsedBeyondTargetStillConserves() {
        // Reaching the target must not switch Power Mode to full brightness;
        // it keeps conserving while the session runs.
        val decision = PowerPolicy.decide(
            PolicyInput(batteryLevel = 90, startLevel = 100, elapsedMinutes = 900),
        )
        assertEquals(PowerLevel.BALANCED, decision.level)
        assertEquals(200, decision.brightness)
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
