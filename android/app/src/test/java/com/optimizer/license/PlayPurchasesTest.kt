package com.optimizer.license

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PlayPurchasesTest {
    private fun entry(
        product: String = PlayPurchases.PRODUCT_ID,
        purchased: Boolean = true,
        pending: Boolean = false,
        token: String = "token",
    ) = PlayPurchases.Entry(listOf(product), purchased, pending, acknowledged = false, token = token)

    @Test
    fun completedPurchaseUnlocks() {
        assertEquals("token", PlayPurchases.decide(listOf(entry())).owned?.token)
    }

    @Test
    fun pendingPaymentDoesNotUnlock() {
        val decision = PlayPurchases.decide(listOf(entry(purchased = false, pending = true)))
        assertNull(decision.owned)
        assertTrue(decision.pending)
    }

    @Test
    fun refundedOrMissingPurchaseLocks() {
        val decision = PlayPurchases.decide(emptyList())
        assertNull(decision.owned)
        assertFalse(decision.pending)
    }

    @Test
    fun otherProductsAndBlankTokensNeverUnlock() {
        assertNull(PlayPurchases.decide(listOf(entry(product = "other"), entry(token = " "))).owned)
    }
}
