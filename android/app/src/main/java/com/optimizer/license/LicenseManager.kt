package com.optimizer.license

import android.content.Context
import android.os.Handler
import android.os.Looper
import com.optimizer.BuildConfig
import com.optimizer.R
import com.optimizer.Store

data class LicenseOutcome(
    val unlocked: Boolean,
    val message: String,
    val entitlementToken: String? = null,
    val revoke: Boolean = false,
)

/**
 * Contract a real payment integration implements.
 *
 * Chosen route: direct APK with a web checkout plus a backend that verifies
 * payment and returns a device-bound entitlement token. The provider verifies
 * the token signature and device key; this manager only stores a token after
 * the provider reports a verified, unlocked outcome.
 */
interface LicenseProvider {
    val id: String
    fun priceLabel(context: Context): String?
    fun isAvailable(context: Context): Boolean
    fun hasValidEntitlement(context: Context): Boolean
    fun purchase(context: Context, callback: (LicenseOutcome) -> Unit)
    fun restore(context: Context, callback: (LicenseOutcome) -> Unit)
}

/**
 * Used when the build has no licence backend URL/signing key, or a provider
 * is not connected. No charge can happen and release builds stay locked.
 */
private object UnavailableLicenseProvider : LicenseProvider {
    override val id: String = "not_connected"

    override fun priceLabel(context: Context): String? = null

    override fun isAvailable(context: Context): Boolean = false

    override fun hasValidEntitlement(context: Context): Boolean = false

    override fun purchase(context: Context, callback: (LicenseOutcome) -> Unit) {
        callback(
            LicenseOutcome(
                unlocked = false,
                message = "Payments are not connected in this build. No charge was made.",
            ),
        )
    }

    override fun restore(context: Context, callback: (LicenseOutcome) -> Unit) {
        callback(
            LicenseOutcome(
                unlocked = false,
                message = "No payment provider is connected, so there is nothing to restore yet.",
            ),
        )
    }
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
    private val provider: LicenseProvider =
        DirectApkLicenseProvider.fromBuildConfig() ?: UnavailableLicenseProvider
    private val mainHandler = Handler(Looper.getMainLooper())

    /**
     * True only in debug builds or the standaloneTest build type (resource
     * override). Release ships main false and a real signed token is required.
     */
    private fun isTestBypass(context: Context): Boolean =
        context.resources.getBoolean(R.bool.license_test_bypass)

    private fun locallyUnlocked(context: Context): Boolean {
        return try {
            provider.hasValidEntitlement(context)
        } catch (_: Throwable) {
            false
        }
    }

    fun isUnlocked(context: Context): Boolean =
        BuildConfig.DEBUG ||
            isTestBypass(context) ||
            locallyUnlocked(context)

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
        val localUnlocked = locallyUnlocked(context)
        val message = overrideMessage ?: when {
            localUnlocked -> "Licence verified on this device."
            connected -> "Ready to purchase. Already paid on this install? Tap Restore purchase."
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

    fun purchase(context: Context, callback: (LicenseState) -> Unit) {
        val appContext = context.applicationContext
        val deliver: (LicenseOutcome) -> Unit = { outcome ->
            val next = try {
                applyOutcome(appContext, outcome)
                state(appContext, outcome.message)
            } catch (_: Throwable) {
                LicenseState(
                    unlocked = false,
                    debugBypass = false,
                    provider = provider.id,
                    providerConnected = false,
                    priceLabel = null,
                    message = "The licence check failed. Try again.",
                )
            }
            mainHandler.post {
                try {
                    callback(next)
                } catch (_: Throwable) {
                    // Screen went away; do not crash the bridge callback.
                }
            }
        }
        try {
            provider.purchase(appContext, deliver)
        } catch (_: Throwable) {
            deliver(
                LicenseOutcome(
                    unlocked = false,
                    message = "The payment provider could not start a purchase. No charge was made.",
                ),
            )
        }
    }

    fun restore(context: Context, callback: (LicenseState) -> Unit) {
        val appContext = context.applicationContext
        val deliver: (LicenseOutcome) -> Unit = { outcome ->
            val next = try {
                applyOutcome(appContext, outcome)
                state(appContext, outcome.message)
            } catch (_: Throwable) {
                LicenseState(
                    unlocked = false,
                    debugBypass = false,
                    provider = provider.id,
                    providerConnected = false,
                    priceLabel = null,
                    message = "The licence check failed. Try again.",
                )
            }
            mainHandler.post {
                try {
                    callback(next)
                } catch (_: Throwable) {
                    // Screen went away; do not crash the bridge callback.
                }
            }
        }
        try {
            provider.restore(appContext, deliver)
        } catch (_: Throwable) {
            deliver(
                LicenseOutcome(
                    unlocked = false,
                    message = "The payment provider could not check purchases. Try again shortly.",
                ),
            )
        }
    }

    private fun applyOutcome(context: Context, outcome: LicenseOutcome) {
        if (outcome.revoke) {
            Store.clearLicenseEntitlement(context)
            return
        }
        val token = outcome.entitlementToken
        if (outcome.unlocked && !token.isNullOrBlank()) {
            Store.setLicenseEntitlement(context, token)
        }
    }
}
