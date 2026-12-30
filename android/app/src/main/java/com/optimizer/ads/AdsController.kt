package com.optimizer.ads

import android.content.Context
import android.os.Handler
import android.os.Looper
import com.google.android.libraries.ads.mobile.sdk.MobileAds
import com.google.android.libraries.ads.mobile.sdk.common.AdLoadCallback
import com.google.android.libraries.ads.mobile.sdk.common.AdRequest
import com.google.android.libraries.ads.mobile.sdk.common.LoadAdError
import com.google.android.libraries.ads.mobile.sdk.initialization.InitializationConfig
import com.google.android.libraries.ads.mobile.sdk.interstitial.InterstitialAd
import com.optimizer.BuildConfig
import com.optimizer.Diag
import com.optimizer.R

/**
 * Google Mobile Ads (GMA Next-Gen SDK) wrapper for the automatic-activation
 * fullscreen ad.
 *
 * The SDK is initialised lazily on a background thread only when an
 * activation ad is actually requested, so the always-on 30% watcher does not
 * initialise ads or contact Google while idle. Release builds use the
 * QuickRecharge AdMob app and interstitial unit IDs; debug and standaloneTest
 * builds use Google's demo test interstitial unit so development taps can
 * never count as invalid traffic on the live unit.
 */
object AdsController {
    @Volatile
    private var initialized = false
    private val initLock = Any()
    private val mainHandler = Handler(Looper.getMainLooper())

    private fun isTestBuild(context: Context): Boolean {
        if (BuildConfig.DEBUG) {
            return true
        }
        return try {
            context.resources.getBoolean(R.bool.license_test_bypass)
        } catch (_: Throwable) {
            false
        }
    }

    fun interstitialUnitId(context: Context): String =
        AdsPolicy.interstitialUnitId(isTestBuild(context))

    /**
     * Initialise the SDK if needed (blocking, call from a background thread)
     * and then load one interstitial. Callbacks are posted to the main thread.
     */
    fun loadInterstitial(
        context: Context,
        onLoaded: (InterstitialAd) -> Unit,
        onFailed: () -> Unit,
    ) {
        val app = context.applicationContext
        try {
            Thread {
                val ready = ensureInitialized(app)
                mainHandler.post {
                    if (!ready) {
                        try {
                            onFailed()
                        } catch (_: Throwable) {
                        }
                        return@post
                    }
                    try {
                        val request = AdRequest.Builder(interstitialUnitId(app)).build()
                        InterstitialAd.load(
                            request,
                            object : AdLoadCallback<InterstitialAd> {
                                override fun onAdLoaded(ad: InterstitialAd) {
                                    try {
                                        onLoaded(ad)
                                    } catch (_: Throwable) {
                                        Diag.record(app, "ad_load_failed")
                                        try {
                                            onFailed()
                                        } catch (_: Throwable) {
                                        }
                                    }
                                }

                                override fun onAdFailedToLoad(adError: LoadAdError) {
                                    Diag.record(app, "ad_load_failed")
                                    try {
                                        onFailed()
                                    } catch (_: Throwable) {
                                    }
                                }
                            },
                        )
                    } catch (_: Throwable) {
                        Diag.record(app, "ad_load_failed")
                        try {
                            onFailed()
                        } catch (_: Throwable) {
                        }
                    }
                }
            }.start()
        } catch (_: Throwable) {
            Diag.record(app, "ad_load_failed")
            mainHandler.post {
                try {
                    onFailed()
                } catch (_: Throwable) {
                }
            }
        }
    }

    private fun ensureInitialized(app: Context): Boolean {
        if (initialized) {
            return true
        }
        synchronized(initLock) {
            if (initialized) {
                return true
            }
            try {
                val config = InitializationConfig.Builder(AdsPolicy.ADMOB_APP_ID).build()
                MobileAds.initialize(app, config)
                initialized = true
                Diag.record(app, "ad_sdk_initialized")
                return true
            } catch (_: Throwable) {
                Diag.record(app, "ad_sdk_init_failed")
                return false
            }
        }
    }
}
