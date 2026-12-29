package com.optimizer.power

import kotlin.math.roundToInt

enum class PowerLevel {
    FULL,
    BALANCED,
    SAVER,
    CRITICAL,
}

data class PolicyInput(
    val batteryLevel: Int,
    val startLevel: Int,
    val elapsedMinutes: Int,
    val targetMinutes: Int = PowerPolicy.TARGET_MINUTES,
    val charging: Boolean = false,
)

data class PolicyDecision(
    val level: PowerLevel,
    /** 0-255. The controller never goes brighter than the user's original. */
    val brightness: Int,
    /** The controller never lengthens the user's original timeout. */
    val screenTimeoutMs: Int,
    val trimBackground: Boolean,
    val reason: String,
)

/**
 * Pure, Android-free decisions. This is the part that is easy to unit test,
 * and the part Kevin's real drain data tunes.
 *
 * Power Mode keeps conserving for the whole on-battery session. It never
 * relaxes back to FULL brightness just because a 10-hour target looks easy:
 * the valid 27–28 Dec 10-hour A/B showed that rule kept brightness at 220 for
 * 92.7% of Run B and produced no savings. High battery holds BALANCED (30/255),
 * from 80% down or whenever the projection is behind target it uses SAVER
 * (15/255), and low battery or a very short projection uses CRITICAL (10/255).
 * The 28–29 Dec run (BALANCED 200 / SAVER 135) projected only +3.2–3.5 h over
 * the 27 Dec Run A baseline, so the brightness caps were lowered for v8.2 to
 * target a much longer runtime in the same screen-on scenario.
 */
object PowerPolicy {
    const val TARGET_MINUTES = 600
    const val MAX_BRIGHTNESS = 255
    const val CRITICAL_BATTERY_LEVEL = 8
    const val LOW_BATTERY_LEVEL = 20
    const val SAVER_AT_OR_BELOW_LEVEL = 80
    const val CRITICAL_PROJECTED_MINUTES = 30

    fun estimateRemainingMinutes(input: PolicyInput): Int {
        val level = input.batteryLevel.coerceIn(0, 100)
        if (input.charging) {
            return 9_999
        }
        val elapsed = input.elapsedMinutes.coerceAtLeast(0)
        if (elapsed < 10) {
            // Not enough evidence yet: about 4 minutes per percent.
            return (level * 4).coerceAtLeast(0)
        }
        val drop = input.startLevel.coerceIn(0, 100) - level
        if (drop <= 0) {
            // Flat or rising while not charging: no measurable drain.
            return 600
        }
        val ratePerMinute = drop.toDouble() / elapsed.toDouble()
        return (level / ratePerMinute)
            .roundToInt()
            .coerceIn(0, 6_000)
    }

    fun decide(input: PolicyInput): PolicyDecision {
        val level = input.batteryLevel.coerceIn(0, 100)
        val target = input.targetMinutes.coerceIn(1, 720)
        val elapsed = input.elapsedMinutes.coerceIn(0, target * 4)
        val targetLeft = (target - elapsed).coerceAtLeast(0)

        if (input.charging) {
            return PolicyDecision(
                level = PowerLevel.FULL,
                brightness = MAX_BRIGHTNESS,
                screenTimeoutMs = 60_000,
                trimBackground = false,
                reason = "charging: power control is paused",
            )
        }

        val projected = estimateRemainingMinutes(input)

        if (level <= CRITICAL_BATTERY_LEVEL) {
            return decision(
                PowerLevel.CRITICAL,
                "battery at $level%: reserve mode",
            )
        }
        if (projected <= CRITICAL_PROJECTED_MINUTES) {
            return decision(
                PowerLevel.CRITICAL,
                "projected ${projected}m left: reserve mode",
            )
        }
        if (level <= LOW_BATTERY_LEVEL) {
            return decision(
                PowerLevel.SAVER,
                "battery at $level%: conserving",
            )
        }
        if (projected < targetLeft) {
            return decision(
                PowerLevel.SAVER,
                "projected ${projected}m, target needs ${targetLeft}m",
            )
        }
        if (level <= SAVER_AT_OR_BELOW_LEVEL) {
            return decision(
                PowerLevel.SAVER,
                "battery at $level%: conserving for extra runtime",
            )
        }
        return decision(
            PowerLevel.BALANCED,
            "battery at $level%: balanced power control",
        )
    }

    /**
     * Effective settings cap: never brighter or longer than the phone's
     * own saved settings. Shared by the controller and the status display
     * so the screen reports what is really applied, not an unreachable target.
     */
    fun effectiveBrightness(originalBrightness: Int, policyBrightness: Int): Int {
        return minOf(
            originalBrightness.coerceIn(1, MAX_BRIGHTNESS),
            policyBrightness.coerceIn(1, MAX_BRIGHTNESS),
        ).coerceIn(10, MAX_BRIGHTNESS)
    }

    fun effectiveTimeoutMs(originalTimeoutMs: Int, policyTimeoutMs: Int): Int {
        return minOf(
            originalTimeoutMs.coerceIn(5_000, 1_800_000),
            policyTimeoutMs,
        ).coerceAtLeast(8_000)
    }

    private fun decision(level: PowerLevel, reason: String): PolicyDecision {
        return when (level) {
            PowerLevel.FULL -> PolicyDecision(
                level = level,
                brightness = MAX_BRIGHTNESS,
                screenTimeoutMs = 60_000,
                trimBackground = false,
                reason = reason,
            )
            PowerLevel.BALANCED -> PolicyDecision(
                level = level,
                brightness = 30,
                screenTimeoutMs = 45_000,
                trimBackground = false,
                reason = reason,
            )
            PowerLevel.SAVER -> PolicyDecision(
                level = level,
                brightness = 15,
                screenTimeoutMs = 30_000,
                trimBackground = true,
                reason = reason,
            )
            PowerLevel.CRITICAL -> PolicyDecision(
                level = level,
                brightness = 10,
                screenTimeoutMs = 15_000,
                trimBackground = true,
                reason = reason,
            )
        }
    }
}
