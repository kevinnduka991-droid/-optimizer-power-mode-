package com.optimizer.license

/** Pure rules for reading the purchases Google Play reports for this account. */
object PlayPurchases {
    const val PRODUCT_ID = "quickrecharge_lifetime"

    data class Entry(
        val productIds: List<String>,
        val purchased: Boolean,
        val pending: Boolean,
        val acknowledged: Boolean,
        val token: String,
    )

    /** [owned] unlocks the app. A pending payment does not, until Google confirms it. */
    data class Decision(val owned: Entry?, val pending: Boolean)

    fun decide(entries: List<Entry>): Decision {
        val ours = entries.filter { PRODUCT_ID in it.productIds }
        return Decision(
            owned = ours.firstOrNull { it.purchased && it.token.isNotBlank() },
            pending = ours.any { it.pending },
        )
    }
}
