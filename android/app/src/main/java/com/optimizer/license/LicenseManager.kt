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
                message = "Payments are not open yet. No charge was made.",
            ),
        )
    }

    override fun restore(context: Context, callback: (LicenseOutcome) -> Unit) {
        callback(
            LicenseOutcome(
                unlocked = false,
                message = "Payments are not open yet, so there is nothing to restore. No charge was made.",
            ),
        )
    }
}

data class LicenseState(
    val unlocked: Boolean,
    val entitlementValid: Boolean,
    val debugBypass: Boolean,
    val provider: String,
    val providerConnected: Boolean,
    val priceLabel: String?,
    val message: String,
    val paymentsOpen: Boolean,
    val trialActive: Boolean,
    val trialExpired: Boolean,
    val trialDaysLeft: Int,
    val trialStartedAt: Long,
    val trialEndsAt: Long,
)

object LicenseManager {
    /**
     * Real checkout is deliberately switched off for now: no payment account
     * or final price has been set up, so every release install gets the
     * 30-day free trial and then stays locked on the honest "payments are not
     * open yet" paywall. Keep the provider/backend code in place for when
     * payments are switched on deliberately.
     */
    private const val PAYMENTS_OPEN = false
    private const val PAYMENTS_CLOSED_MESSAGE =
        "Payments are not open yet. No payment account or price is set up, so no charge can be made."

    private val provider: LicenseProvider =
        DirectApkLicenseProvider.fromBuildConfig() ?: UnavailableLicenseProvider
    private val mainHandler = Handler(Looper.getMainLooper())

    /**
     * True only in debug builds or the standaloneTest build type (resource
     * override). Release ships main false and a real signed token or active
     * trial is required.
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

    private fun trialFor(context: Context): TrialPolicy.Status {
        val startedAt = try {
            Store.trialStartedAt(context)
        } catch (_: Throwable) {
            System.currentTimeMillis()
        }
        return TrialPolicy.status(startedAt, System.currentTimeMillis())
    }

    fun isUnlocked(context: Context): Boolean {
        if (BuildConfig.DEBUG || isTestBypass(context)) {
            return true
        }
        return trialFor(context).active || locallyUnlocked(context)
    }

    fun state(context: Context, overrideMessage: String? = null): LicenseState {
        val trial = trialFor(context)
        val paymentsOpen = PAYMENTS_OPEN
        val connected = try {
            paymentsOpen && provider.isAvailable(context)
        } catch (_: Throwable) {
            false
        }
        val price = if (paymentsOpen) {
            try {
                provider.priceLabel(context)
            } catch (_: Throwable) {
                null
            }
        } else {
            null
        }
        if (BuildConfig.DEBUG || isTestBypass(context)) {
            return LicenseState(
                unlocked = true,
                entitlementValid = false,
                debugBypass = true,
                provider = provider.id,
                providerConnected = connected,
                priceLabel = price,
                message = overrideMessage
                    ?: if (BuildConfig.DEBUG) {
                        "Developer build: licence gate and trial bypassed for testing."
                    } else {
                        "Standalone test build: licence gate bypassed for drain testing."
                    },
                paymentsOpen = paymentsOpen,
                trialActive = trial.active,
                trialExpired = trial.expired,
                trialDaysLeft = trial.daysLeft,
                trialStartedAt = trial.startedAt,
                trialEndsAt = trial.endsAt,
            )
        }
        val localUnlocked = locallyUnlocked(context)
        val plural = if (trial.daysLeft == 1) "day" else "days"
        val message = overrideMessage ?: when {
            localUnlocked -> "Licence verified on this device."
            trial.expired ->
                "Your 30-day free trial has ended. Payments are not open yet, so QuickRecharge is locked for now."
            else ->
                "Free trial active: ${trial.daysLeft} $plural left. Payments are not open yet — nothing is charged during the trial."
        }
        return LicenseState(
            unlocked = localUnlocked || trial.active,
            entitlementValid = localUnlocked,
            debugBypass = false,
            provider = provider.id,
            providerConnected = connected,
            priceLabel = price,
            message = message,
            paymentsOpen = paymentsOpen,
            trialActive = trial.active,
            trialExpired = trial.expired,
            trialDaysLeft = trial.daysLeft,
            trialStartedAt = trial.startedAt,
            trialEndsAt = trial.endsAt,
        )
    }

    private fun closedMessage(context: Context): LicenseState {
        val base = state(context, PAYMENTS_CLOSED_MESSAGE)
        val trial = trialFor(context)
        val message = if (base.unlocked && trial.active) {
            "Payments are not open yet. Your free trial has ${trial.daysLeft} ${if (trial.daysLeft == 1) "day" else "days"} left; no charge was made."
        } else if (!base.unlocked) {
            "Payments are not open yet. No payment account or price is set up, so no charge can be made."
        } else {
            PAYMENTS_CLOSED_MESSAGE
        }
        return base.copy(message = message)
    }

    fun purchase(context: Context, callback: (LicenseState) -> Unit) {
        val appContext = context.applicationContext
        if (!PAYMENTS_OPEN) {
            mainHandler.post {
                try {
                    callback(closedMessage(appContext))
                } catch (_: Throwable) {
                    // Screen went away; do not crash the bridge callback.
                }
            }
            return
        }
        val deliver: (LicenseOutcome) -> Unit = { outcome ->
            val next = try {
                applyOutcome(appContext, outcome)
                state(appContext, outcome.message)
            } catch (_: Throwable) {
                LicenseState(
                    unlocked = false,
                    entitlementValid = false,
                    debugBypass = false,
                    provider = provider.id,
                    providerConnected = false,
                    priceLabel = null,
                    message = "The licence check failed. Try again.",
                    paymentsOpen = false,
                    trialActive = false,
                    trialExpired = false,
                    trialDaysLeft = 0,
                    trialStartedAt = 0L,
                    trialEndsAt = 0L,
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
        if (!PAYMENTS_OPEN) {
            mainHandler.post {
                try {
                    callback(closedMessage(appContext))
                } catch (_: Throwable) {
                    // Screen went away; do not crash the bridge callback.
                }
            }
            return
        }
        val deliver: (LicenseOutcome) -> Unit = { outcome ->
            val next = try {
                applyOutcome(appContext, outcome)
                state(appContext, outcome.message)
            } catch (_: Throwable) {
                LicenseState(
                    unlocked = false,
                    entitlementValid = false,
                    debugBypass = false,
                    provider = provider.id,
                    providerConnected = false,
                    priceLabel = null,
                    message = "The licence check failed. Try again.",
                    paymentsOpen = false,
                    trialActive = false,
                    trialExpired = false,
                    trialDaysLeft = 0,
                    trialStartedAt = 0L,
                    trialEndsAt = 0L,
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
