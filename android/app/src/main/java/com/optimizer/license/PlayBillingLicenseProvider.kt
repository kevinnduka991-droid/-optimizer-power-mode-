package com.optimizer.license

import android.app.Activity
import android.content.Context
import android.os.Handler
import android.os.Looper
import com.android.billingclient.api.AcknowledgePurchaseParams
import com.android.billingclient.api.BillingClient
import com.android.billingclient.api.BillingClient.BillingResponseCode
import com.android.billingclient.api.BillingClientStateListener
import com.android.billingclient.api.BillingFlowParams
import com.android.billingclient.api.BillingResult
import com.android.billingclient.api.PendingPurchasesParams
import com.android.billingclient.api.ProductDetails
import com.android.billingclient.api.Purchase
import com.android.billingclient.api.QueryProductDetailsParams
import com.android.billingclient.api.QueryPurchasesParams
import com.optimizer.Store

/**
 * One-time unlock sold through Google Play.
 *
 * Google Play sets the price for the buyer's country, takes the payment and
 * remembers the purchase on the buyer's Google account, so Restore purchase
 * also works on a new phone. All state here is used on the main thread only.
 */
class PlayBillingLicenseProvider : LicenseProvider {
    override val id: String = ID

    private val mainHandler = Handler(Looper.getMainLooper())
    private var client: BillingClient? = null
    private var connecting = false
    private val waiting = mutableListOf<(Int) -> Unit>()
    private var purchaseCallback: ((LicenseOutcome) -> Unit)? = null

    @Volatile
    private var product: ProductDetails? = null

    override fun priceLabel(context: Context): String? =
        product?.oneTimePurchaseOfferDetails?.formattedPrice

    override fun isAvailable(context: Context): Boolean = product != null

    override fun hasValidEntitlement(context: Context): Boolean =
        Store.licenseEntitlement(context).startsWith(TOKEN_PREFIX)

    override fun purchase(
        context: Context,
        activity: Activity?,
        callback: (LicenseOutcome) -> Unit,
    ) {
        withProduct(context) { billing, details ->
            if (details == null || activity == null || activity.isFinishing) {
                callback(LicenseOutcome(false, UNAVAILABLE))
                return@withProduct
            }
            val item = BillingFlowParams.ProductDetailsParams.newBuilder()
                .setProductDetails(details)
            details.oneTimePurchaseOfferDetails?.offerToken
                ?.takeIf { it.isNotEmpty() }
                ?.let { item.setOfferToken(it) }
            finishPurchase(LicenseOutcome(false, "The earlier purchase was replaced. No charge was made."))
            purchaseCallback = callback
            val result = billing.launchBillingFlow(
                activity,
                BillingFlowParams.newBuilder()
                    .setProductDetailsParamsList(listOf(item.build()))
                    .build(),
            )
            if (result.responseCode != BillingResponseCode.OK) {
                onPurchaseResult(context, result.responseCode, emptyList())
            }
        }
    }

    override fun restore(context: Context, callback: (LicenseOutcome) -> Unit) {
        withProduct(context) { billing, _ ->
            val params = QueryPurchasesParams.newBuilder()
                .setProductType(BillingClient.ProductType.INAPP)
                .build()
            billing.queryPurchasesAsync(params) { result, purchases ->
                mainHandler.post {
                    if (result.responseCode != BillingResponseCode.OK) {
                        // Never lock a paying user because Google Play is unreachable.
                        callback(LicenseOutcome(false, UNAVAILABLE))
                    } else {
                        callback(settle(purchases, restoring = true))
                    }
                }
            }
        }
    }

    private fun onPurchaseResult(context: Context, code: Int, purchases: List<Purchase>) {
        when (code) {
            BillingResponseCode.OK -> finishPurchase(settle(purchases, restoring = false))
            BillingResponseCode.USER_CANCELED ->
                finishPurchase(LicenseOutcome(false, "Purchase cancelled. No charge was made."))
            BillingResponseCode.ITEM_ALREADY_OWNED -> restore(context) { finishPurchase(it) }
            else -> finishPurchase(
                LicenseOutcome(
                    false,
                    "Google Play could not finish the purchase. If you were charged, tap Restore purchase.",
                ),
            )
        }
    }

    private fun finishPurchase(outcome: LicenseOutcome) {
        val callback = purchaseCallback
        purchaseCallback = null
        callback?.invoke(outcome)
    }

    private fun settle(purchases: List<Purchase>, restoring: Boolean): LicenseOutcome {
        val decision = PlayPurchases.decide(
            purchases.map { purchase ->
                PlayPurchases.Entry(
                    productIds = purchase.productsList.map { it.productId },
                    purchased = purchase.purchaseState == Purchase.PurchaseState.PURCHASED,
                    pending = purchase.purchaseState == Purchase.PurchaseState.PENDING,
                    acknowledged = purchase.isAcknowledged,
                    token = purchase.purchaseToken,
                )
            },
        )
        val owned = decision.owned
        if (owned != null) {
            if (!owned.acknowledged) {
                // Google refunds a purchase that is not acknowledged within
                // three days. Every later sync retries this if it fails.
                client?.acknowledgePurchase(
                    AcknowledgePurchaseParams.newBuilder()
                        .setPurchaseToken(owned.token)
                        .build(),
                ) { }
            }
            return LicenseOutcome(
                unlocked = true,
                message = "QuickRecharge is unlocked. Thank you.",
                entitlementToken = TOKEN_PREFIX + owned.token,
            )
        }
        if (decision.pending) {
            return LicenseOutcome(
                unlocked = false,
                message = "Your payment is still being processed. QuickRecharge unlocks when Google Play confirms it.",
                revoke = restoring,
            )
        }
        return LicenseOutcome(
            unlocked = false,
            message = "No QuickRecharge purchase was found on this Google account.",
            revoke = restoring,
        )
    }

    /** Connects, makes sure the product and its local price are loaded, then runs [then]. */
    private fun withProduct(context: Context, then: (BillingClient, ProductDetails?) -> Unit) {
        mainHandler.post {
            val billing = clientFor(context.applicationContext)
            connect(billing) { code ->
                if (code != BillingResponseCode.OK) {
                    then(billing, null)
                    return@connect
                }
                val params = QueryProductDetailsParams.newBuilder()
                    .setProductList(
                        listOf(
                            QueryProductDetailsParams.Product.newBuilder()
                                .setProductId(PlayPurchases.PRODUCT_ID)
                                .setProductType(BillingClient.ProductType.INAPP)
                                .build(),
                        ),
                    )
                    .build()
                billing.queryProductDetailsAsync(params) { result, found ->
                    mainHandler.post {
                        if (result.responseCode == BillingResponseCode.OK) {
                            product = found.productDetailsList.firstOrNull()
                        }
                        then(billing, product)
                    }
                }
            }
        }
    }

    private fun clientFor(appContext: Context): BillingClient =
        client ?: BillingClient.newBuilder(appContext)
            .setListener { result, purchases ->
                mainHandler.post {
                    onPurchaseResult(appContext, result.responseCode, purchases.orEmpty())
                }
            }
            .enablePendingPurchases(
                PendingPurchasesParams.newBuilder().enableOneTimeProducts().build(),
            )
            .enableAutoServiceReconnection()
            .build()
            .also { client = it }

    private fun connect(billing: BillingClient, then: (Int) -> Unit) {
        if (billing.isReady) {
            then(BillingResponseCode.OK)
            return
        }
        waiting += then
        if (connecting) {
            return
        }
        connecting = true
        billing.startConnection(
            object : BillingClientStateListener {
                override fun onBillingSetupFinished(result: BillingResult) {
                    mainHandler.post { connected(result.responseCode) }
                }

                override fun onBillingServiceDisconnected() {
                    mainHandler.post { connected(BillingResponseCode.SERVICE_DISCONNECTED) }
                }
            },
        )
    }

    private fun connected(code: Int) {
        connecting = false
        val ready = waiting.toList()
        waiting.clear()
        ready.forEach { it(code) }
    }

    companion object {
        const val ID = "google_play"
        private const val TOKEN_PREFIX = "play:"
        private const val UNAVAILABLE =
            "Google Play purchases are not available right now. No charge was made. Check your internet and Play Store sign-in, then try again."
    }
}
