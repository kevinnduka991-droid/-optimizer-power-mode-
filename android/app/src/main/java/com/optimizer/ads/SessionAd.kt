package com.optimizer.ads

import android.app.Activity
import com.google.android.libraries.ads.mobile.sdk.common.FullScreenContentError
import com.google.android.libraries.ads.mobile.sdk.interstitial.InterstitialAd
import com.google.android.libraries.ads.mobile.sdk.interstitial.InterstitialAdEventCallback
import com.optimizer.Diag
import com.optimizer.license.LicenseManager
import java.lang.ref.WeakReference

/**
 * One fullscreen ad at a natural break: loaded while the session summary is
 * open and shown when the user closes it. The app never opens itself to show
 * an ad and never makes the user wait for one. Main thread only.
 */
object SessionAd {
    private var ad: InterstitialAd? = null
    private var owner = WeakReference<Activity>(null)

    /** Identifies the newest request, so a late reply to an old one is dropped. */
    private var request = 0

    fun prepare(activity: Activity) {
        clear(activity)
        // A locked app (trial over, no licence) shows only the paywall.
        if (!LicenseManager.isUnlocked(activity)) {
            Diag.record(activity, "ad_skipped_locked")
            return
        }
        if (LicenseManager.isPurchased(activity)) {
            Diag.record(activity, "ad_skipped_purchased")
            return
        }
        owner = WeakReference(activity)
        val current = ++request
        val context = activity.applicationContext
        AdsController.loadInterstitial(
            context = context,
            onLoaded = { loaded ->
                activity.runOnUiThread {
                    if (current == request) {
                        ad = loaded
                        Diag.record(context, "ad_ready")
                    } else {
                        loaded.destroy()
                        Diag.record(context, "ad_dropped")
                    }
                }
            },
            onFailed = {},
        )
    }

    /** Shows the ad if it is ready. If not, the user simply carries on. */
    fun show(activity: Activity) {
        val ready = ad
        ad = null
        request++
        if (ready == null) {
            Diag.record(activity, "ad_not_ready")
            return
        }
        val context = activity.applicationContext
        ready.adEventCallback = object : InterstitialAdEventCallback {
            override fun onAdShowedFullScreenContent() = Diag.record(context, "ad_shown")

            override fun onAdImpression() = Diag.record(context, "ad_impression")

            override fun onAdDismissedFullScreenContent() {
                Diag.record(context, "ad_dismissed")
                activity.runOnUiThread { ready.destroy() }
            }

            override fun onAdFailedToShowFullScreenContent(
                fullScreenContentError: FullScreenContentError,
            ) {
                Diag.record(context, "ad_show_failed")
                activity.runOnUiThread { ready.destroy() }
            }
        }
        ready.show(activity)
    }

    fun clear(activity: Activity) {
        val current = owner.get()
        if (current != null && current !== activity) {
            return
        }
        request++
        ad?.destroy()
        ad = null
    }
}
