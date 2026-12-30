package com.optimizer

import android.app.AlertDialog
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.TextView
import androidx.core.view.WindowCompat
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate
import com.google.android.libraries.ads.mobile.sdk.common.FullScreenContentError
import com.google.android.libraries.ads.mobile.sdk.interstitial.InterstitialAd
import com.google.android.libraries.ads.mobile.sdk.interstitial.InterstitialAdEventCallback
import com.optimizer.ads.AdsController
import com.optimizer.license.LicenseManager

class MainActivity : ReactActivity() {

    private val mainHandler = Handler(Looper.getMainLooper())
    private var adOverlay: View? = null
    private var activationAd: InterstitialAd? = null
    private var adTimeout: Runnable? = null
    private var activationAdActive = false
    private var adLoaded = false

    override fun onCreate(savedInstanceState: Bundle?) {
        // React Native screens expect null (not a restored fragment state).
        super.onCreate(null)
        try {
            // Prevent edge-to-edge overlap with status bar on Android 15+ (SDK 35).
            WindowCompat.setDecorFitsSystemWindows(window, true)
        } catch (_: Throwable) {
        }
        showLastCrashIfAny()
        maybeShowActivationAd(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        maybeShowActivationAd(intent)
    }

    override fun onDestroy() {
        cleanupActivationAd()
        super.onDestroy()
    }

    override fun getMainComponentName(): String = "Optimizer"

    override fun createReactActivityDelegate(): ReactActivityDelegate =
        DefaultReactActivityDelegate(this, mainComponentName, false)

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray,
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == OptimizerModule.REQUEST_NOTIFICATIONS) {
            try {
                EventBus.emit("optimizerStatus")
            } catch (_: Throwable) {
                // UI refresh is best-effort.
            }
        }
    }

    /**
     * Automatic activation at 30% sets a persisted flag and tries to bring
     * this activity to the front. If Android blocks that background launch,
     * the flag stays set and the next time the user opens the app the ad is
     * still shown first. A normal manual app open has no flag and no ad.
     */
    private fun maybeShowActivationAd(intent: Intent?) {
        val flagged = intent?.getBooleanExtra(EXTRA_AUTO_ACTIVATION, false) == true
        val pending = try {
            Store.pendingActivationAd(this)
        } catch (_: Throwable) {
            false
        }
        if (!flagged && !pending) {
            return
        }
        try {
            intent?.removeExtra(EXTRA_AUTO_ACTIVATION)
        } catch (_: Throwable) {
        }
        try {
            Store.setPendingActivationAd(this, false)
        } catch (_: Throwable) {
        }
        // Never show an ad when the 30-day trial has expired and no licence
        // is stored: a locked app shows only the paywall.
        val allowed = try {
            LicenseManager.isUnlocked(this)
        } catch (_: Throwable) {
            false
        }
        if (!allowed) {
            Diag.record(this, "activation_ad_skipped_locked")
            return
        }
        Diag.record(this, "activation_ad_triggered")
        showActivationAdFirst()
    }

    /**
     * Cover the app with a dark brand overlay while the ads SDK initialises
     * and loads, then show the interstitial full screen. The overlay is
     * removed once the ad is dismissed/fails or after a short timeout, so a
     * missing network can never block the app for long.
     */
    private fun showActivationAdFirst() {
        if (activationAdActive) {
            return
        }
        activationAdActive = true
        adLoaded = false
        val overlay = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#070907"))
            isClickable = true
            addView(
                TextView(this@MainActivity).apply {
                    text = "QuickRecharge"
                    textSize = 16f
                    setTextColor(Color.parseColor("#C9FF3D"))
                    gravity = Gravity.CENTER
                },
                FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT,
                ),
            )
        }
        try {
            addContentView(
                overlay,
                ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT,
                ),
            )
            adOverlay = overlay
        } catch (_: Throwable) {
            Diag.record(this, "ad_overlay_failed")
        }

        val timeout = Runnable {
            if (!activationAdActive || adLoaded) {
                return@Runnable
            }
            Diag.record(this, "ad_load_timeout")
            cleanupActivationAd()
        }
        adTimeout = timeout
        mainHandler.postDelayed(timeout, AD_LOAD_TIMEOUT_MS)

        AdsController.loadInterstitial(
            context = this,
            onLoaded = { ad ->
                runOnUiThread {
                    if (!activationAdActive || isFinishing || isDestroyed) {
                        Diag.record(this, "ad_dropped")
                        cleanupActivationAd()
                        return@runOnUiThread
                    }
                    adLoaded = true
                    cancelAdTimeout()
                    activationAd = ad
                    ad.adEventCallback = object : InterstitialAdEventCallback {
                        override fun onAdShowedFullScreenContent() {
                            Diag.record(this@MainActivity, "ad_shown")
                        }

                        override fun onAdDismissedFullScreenContent() {
                            Diag.record(this@MainActivity, "ad_dismissed")
                            cleanupActivationAd()
                        }

                        override fun onAdFailedToShowFullScreenContent(
                            fullScreenContentError: FullScreenContentError,
                        ) {
                            Diag.record(this@MainActivity, "ad_show_failed")
                            cleanupActivationAd()
                        }

                        override fun onAdImpression() {
                            Diag.record(this@MainActivity, "ad_impression")
                        }
                    }
                    try {
                        ad.show(this@MainActivity)
                    } catch (_: Throwable) {
                        Diag.record(this@MainActivity, "ad_show_failed")
                        cleanupActivationAd()
                    }
                }
            },
            onFailed = {
                runOnUiThread {
                    if (activationAdActive) {
                        cleanupActivationAd()
                    }
                }
            },
        )
    }

    private fun cancelAdTimeout() {
        adTimeout?.let { mainHandler.removeCallbacks(it) }
        adTimeout = null
    }

    private fun cleanupActivationAd() {
        cancelAdTimeout()
        val ad = activationAd
        activationAd = null
        try {
            ad?.destroy()
        } catch (_: Throwable) {
        }
        activationAdActive = false
        adLoaded = false
        val overlay = adOverlay
        adOverlay = null
        if (overlay != null) {
            try {
                (overlay.parent as? ViewGroup)?.removeView(overlay)
            } catch (_: Throwable) {
            }
        }
    }

    private fun showLastCrashIfAny() {
        try {
            val crash = Diag.lastCrash(this) ?: return
            val json = try {
                org.json.JSONObject(crash)
            } catch (_: Throwable) {
                null
            }
            val message = json?.optString("message").orEmpty().ifBlank { crash.take(500) }
            val stack = json?.optString("stack").orEmpty()
            val fullText = if (stack.isBlank()) message else "$message\n\n$stack"
            window?.decorView?.post {
                try {
                    AlertDialog.Builder(this)
                        .setTitle("QuickRecharge recovered from a crash")
                        .setMessage(message.take(800))
                        .setPositiveButton("OK") { _, _ ->
                            try { Diag.clearLastCrash(this) } catch (_: Throwable) {}
                        }
                        .setNeutralButton("Copy") { _, _ ->
                            try {
                                val clipboard = getSystemService(Context.CLIPBOARD_SERVICE)
                                    as? ClipboardManager
                                clipboard?.setPrimaryClip(
                                    ClipData.newPlainText("QuickRecharge crash", fullText),
                                )
                            } catch (_: Throwable) {
                            }
                        }
                        .setOnDismissListener {
                            try { Diag.clearLastCrash(this) } catch (_: Throwable) {}
                        }
                        .show()
                } catch (_: Throwable) {
                    try { Diag.clearLastCrash(this) } catch (_: Throwable) {}
                }
            }
        } catch (_: Throwable) {
            // Never crash the crash reporter.
        }
    }

    companion object {
        const val EXTRA_AUTO_ACTIVATION = "auto_activation_ad"
        private const val AD_LOAD_TIMEOUT_MS = 7_000L
    }
}
