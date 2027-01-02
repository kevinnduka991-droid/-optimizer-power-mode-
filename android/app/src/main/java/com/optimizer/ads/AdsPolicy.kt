package com.optimizer.ads

/**
 * Pure AdMob identifiers and unit selection.
 *
 * Release builds serve the QuickRecharge AdMob app and interstitial unit.
 * Debug and standaloneTest builds use Google's official test interstitial
 * unit so development taps can never count as invalid traffic on the live
 * unit.
 */
object AdsPolicy {
    const val ADMOB_APP_ID = "ca-app-pub-5536959332977881~2685110602"
    const val RELEASE_INTERSTITIAL_UNIT_ID = "ca-app-pub-5536959332977881/3836887668"
    const val TEST_INTERSTITIAL_UNIT_ID = "ca-app-pub-3940256099942544/1033173712"
    const val ANDROID_METADATA_NAME = "com.google.android.gms.ads.APPLICATION_ID"

    fun interstitialUnitId(isTestBuild: Boolean): String =
        if (isTestBuild) TEST_INTERSTITIAL_UNIT_ID else RELEASE_INTERSTITIAL_UNIT_ID
}
