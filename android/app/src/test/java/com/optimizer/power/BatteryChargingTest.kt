package com.optimizer.power

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Pure JVM tests for charger detection from the sticky battery broadcast.
 * Regression: Android 15's BatteryManager.isCharging() follows BatteryStats
 * and reports false while the battery is flat or falling even on a charger.
 */
class BatteryChargingTest {
    @Test
    fun unpluggedDischargingIsNotCharging() {
        assertFalse(BatteryCharging.isPluggedOrCharging(plugged = 0, status = 3))
    }

    @Test
    fun usbPluggedIsChargingEvenWhenStatusSaysDischarging() {
        assertTrue(BatteryCharging.isPluggedOrCharging(plugged = 2, status = 3))
    }

    @Test
    fun acPluggedIsCharging() {
        assertTrue(BatteryCharging.isPluggedOrCharging(plugged = 1, status = 2))
    }

    @Test
    fun chargingOrFullStatusCountsWithoutPluggedExtra() {
        assertTrue(BatteryCharging.isPluggedOrCharging(plugged = 0, status = 2))
        assertTrue(BatteryCharging.isPluggedOrCharging(plugged = 0, status = 5))
    }

    @Test
    fun notChargingAndUnknownAreNotChargingWhenUnplugged() {
        assertFalse(BatteryCharging.isPluggedOrCharging(plugged = 0, status = 4))
        assertFalse(BatteryCharging.isPluggedOrCharging(plugged = 0, status = -1))
    }

    @Test
    fun liveCapacityWinsOverStaleStickyLevel() {
        assertEquals(53, BatteryCharging.chooseLevel(100, 53))
        assertEquals(53, BatteryCharging.chooseLevel(100, 0))
        assertEquals(100, BatteryCharging.chooseLevel(100, 100))
    }

    @Test
    fun invalidCapacityFallsBackToStickyLevel() {
        assertEquals(77, BatteryCharging.chooseLevel(77, null))
        assertEquals(77, BatteryCharging.chooseLevel(77, -1))
        assertEquals(77, BatteryCharging.chooseLevel(77, 101))
        assertEquals(100, BatteryCharging.chooseLevel(150, null))
        assertEquals(0, BatteryCharging.chooseLevel(-5, null))
    }
}
