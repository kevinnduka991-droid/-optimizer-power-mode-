package com.optimizer

import android.app.AlertDialog
import android.os.Bundle
import androidx.core.view.WindowCompat
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultReactActivityDelegate

class MainActivity : ReactActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        // React Native screens expect null (not a restored fragment state).
        super.onCreate(null)
        try {
            // Prevent edge-to-edge overlap with status bar on Android 15+ (SDK 35).
            WindowCompat.setDecorFitsSystemWindows(window, true)
        } catch (_: Throwable) {
        }
        showLastCrashIfAny()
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
            val message = try {
                org.json.JSONObject(crash).optString("message", crash)
            } catch (_: Throwable) {
                crash.take(500)
            }
            window?.decorView?.post {
                try {
                    AlertDialog.Builder(this)
                        .setTitle("Optimizer recovered from a crash")
                        .setMessage(message.take(800))
                        .setPositiveButton("OK") { _, _ ->
                            try { Diag.clearLastCrash(this) } catch (_: Throwable) {}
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
