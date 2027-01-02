package com.optimizer

import android.app.AlertDialog
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.os.Bundle
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate
import com.optimizer.ads.SessionAd

class MainActivity : ReactActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        // React Native screens expect null (not a restored fragment state).
        super.onCreate(null)
        try {
            SystemBars.padContent(this)
        } catch (_: Throwable) {
        }
        showLastCrashIfAny()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
    }

    override fun onDestroy() {
        SessionAd.clear(this)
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
}
