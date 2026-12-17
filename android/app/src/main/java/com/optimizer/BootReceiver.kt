package com.optimizer

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.optimizer.power.AutoStartController

/**
 * Restarts the 30% watcher after a reboot or app update. Uses the existing
 * specialUse foreground service type, which Android 15 allows from
 * BOOT_COMPLETED. Failures are logged as a count-only event and never crash.
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action != Intent.ACTION_BOOT_COMPLETED &&
            action != Intent.ACTION_MY_PACKAGE_REPLACED
        ) {
            return
        }
        Diag.record(context, "boot_received")
        try {
            AutoStartController.sync(context)
        } catch (_: Throwable) {
            Diag.record(context, "watcher_sync_failed")
        }
    }
}
