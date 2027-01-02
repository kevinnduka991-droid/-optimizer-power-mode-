package com.optimizer.ads

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AdsPolicyTest {
    @Test
    fun releaseUsesQuickRechargeInterstitialUnit() {
        assertEquals(
            "ca-app-pub-5536959332977881/3836887668",
            AdsPolicy.interstitialUnitId(isTestBuild = false),
        )
    }

    @Test
    fun testBuildsUseGoogleTestInterstitialUnit() {
        assertEquals(
            "ca-app-pub-3940256099942544/1033173712",
            AdsPolicy.interstitialUnitId(isTestBuild = true),
        )
    }

    @Test
    fun releaseAndTestUnitsStayDistinct() {
        assertNotEquals(
            AdsPolicy.interstitialUnitId(isTestBuild = false),
            AdsPolicy.interstitialUnitId(isTestBuild = true),
        )
        assertEquals(
            "ca-app-pub-5536959332977881~2685110602",
            AdsPolicy.ADMOB_APP_ID,
        )
        assertTrue(AdsPolicy.RELEASE_INTERSTITIAL_UNIT_ID.startsWith("ca-app-pub-5536959332977881/"))
    }
}
