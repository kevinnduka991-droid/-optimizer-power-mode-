package com.optimizer.license

import android.content.Context
import com.optimizer.BuildConfig
import com.optimizer.R
import com.optimizer.Store

data class LicenseOutcome(
    val unlocked: Boolean,
    val message: String,
    val entitlementToken: String? = null,
)

/**
 * Contract a real payment integration must implement.
 *
 * Two honest routes:
 *  - Google Play Billing: a one-time non-consumable product. Purchase and
 *    restore come from Play, tied to the buyer's Google account. Needs Play
 *    Console distribution and product setup.
 *  - Direct APK: a web checkout plus a backend that verifies payment and
 *    returns a device-bound entitlement token. Re-downloading without that
 *    entitlement must stay locked.
 *
 * The provider owns verification. This class only stores a token after the
 * provider reports a verified, unlocked outcome.
 */
interface LicenseProvider {
    val id: String
    fun priceLabel(context: Context): String?
    fun isAvailable(context: Context): Boolean
    fun purchase(context: Context): LicenseOutcome
    fun restore(context: Context): LicenseOutcome
}

/**
 * Deliberately not connected yet. No charge can happen and release builds
 * stay locked. Replace this object with a real provider when Kevin chooses
 * and connects a payment route.
 */
private object UnavailableLicenseProvider : LicenseProvider {
    override val id: String = "not_connected"

    override fun priceLabel(context: Context): String? = null

    override fun isAvailable(context: Context): Boolean = false

    override fun purchase(context: Context): LicenseOutcome =
        LicenseOutcome(
            unlocked = false,
            message = "Payments are not connected in this build. No charge was made.",
        )

    override fun restore(context: Context): LicenseOutcome =
        LicenseOutcome(
            unlocked = false,
            message = "No payment provider is connected, so there is nothing to restore yet.",
        )
}

data class LicenseState(
    val unlocked: Boolean,
    val debugBypass: Boolean,
    val provider: String,
    val providerConnected: Boolean,
    val priceLabel: String?,
    val message: String,
)

object LicenseManager {
    private val provider: LicenseProvider = UnavailableLicenseProvider

    /**
     * True only in the standaloneTest build type (src/standaloneTest resource
     * override). Release ships the main false value, so it stays locked.
     */
    private fun isTestBypass(context: Context): Boolean =
        context.resources.getBoolean(R.bool.license_test_bypass)

    fun isUnlocked(context: Context): Boolean =
        BuildConfig.DEBUG ||
            isTestBypass(context) ||
            Store.licenseEntitlement(context).isNotBlank()

    fun state(context: Context, overrideMessage: String? = null): LicenseState {
        val connected = try {
            provider.isAvailable(context)
        } catch (_: Throwable) {
            false
        }
        val price = try {
            provider.priceLabel(context)
        } catch (_: Throwable) {
            null
        }
        if (BuildConfig.DEBUG || isTestBypass(context)) {
            return LicenseState(
                unlocked = true,
                debugBypass = true,
                provider = provider.id,
                providerConnected = connected,
                priceLabel = price,
                message = overrideMessage
                    ?: if (BuildConfig.DEBUG) {
                        "Developer build: licence gate bypassed for testing."
                    } else {
                        "Standalone test build: licence gate bypassed for drain testing."
                    },
            )
        }
        val localUnlocked = Store.licenseEntitlement(context).isNotBlank()
        val message = overrideMessage ?: when {
            localUnlocked -> "Licence verified on this device."
            connected -> "Ready to purchase."
            else -> "Payments are not connected yet. This build cannot be purchased or unlocked."
        }
        return LicenseState(
            unlocked = localUnlocked,
            debugBypass = false,
            provider = provider.id,
            providerConnected = connected,
            priceLabel = price,
            message = message,
        )
    }

    fun purchase(context: Context): LicenseState {
        val outcome = try {
            provider.purchase(context)
        } catch (_: Throwable) {
            LicenseOutcome(false, "The payment provider could not start a purchase.")
        }
        applyOutcome(context, outcome)
        return state(context, outcome.message)
    }

    fun restore(context: Context): LicenseState {
        val outcome = try {
            provider.restore(context)
        } catch (_: Throwable) {
            LicenseOutcome(false, "The payment provider could not check purchases.")
        }
        applyOutcome(context, outcome)
        return state(context, outcome.message)
    }

    private fun applyOutcome(context: Context, outcome: LicenseOutcome) {
        val token = outcome.entitlementToken
        if (outcome.unlocked && !token.isNullOrBlank()) {
            Store.setLicenseEntitlement(context, token)
        }
    }
}
