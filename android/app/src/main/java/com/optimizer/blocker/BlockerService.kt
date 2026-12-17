package com.optimizer.blocker

import android.accessibilityservice.AccessibilityService
import android.os.SystemClock
import android.view.accessibility.AccessibilityEvent
import com.optimizer.Diag
import com.optimizer.EventBus
import com.optimizer.Store

/**
 * The blocker.
 *
 * It looks only at the package name of the window that just came forward.
 * It cannot retrieve window content (see accessibility_service_config.xml),
 * and it never writes a package name to the diagnostic log.
 */
class BlockerService : AccessibilityService() {
    private var lastBlockAt = 0L
    private var lastBlockedPackage = ""

    override fun onServiceConnected() {
        super.onServiceConnected()
        Diag.record(this, "blocker_connected")
        EventBus.emit("optimizerStatus")
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        val current = event ?: return
        if (current.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
            return
        }
        val packageName = current.packageName?.toString()?.trim().orEmpty()
        if (packageName.isEmpty()) {
            return
        }
        if (!Store.isActive(this)) {
            return
        }
        if (AppCatalog.isAlwaysAllowed(this, packageName)) {
            return
        }
        val allowed = Store.whitelist(this)
        if (allowed.contains(packageName)) {
            return
        }

        // A launch can produce several window events. One trip home is enough.
        // Suppress rapid repeats from the same package for a little longer so
        // deep links / redirect activities do not double-count one launch.
        val now = SystemClock.uptimeMillis()
        val sameAppRepeat =
            packageName == lastBlockedPackage && now - lastBlockAt < 1_500L
        if (sameAppRepeat || now - lastBlockAt < 400L) {
            return
        }
        lastBlockAt = now
        lastBlockedPackage = packageName

        val wentHome = try {
            performGlobalAction(GLOBAL_ACTION_HOME)
        } catch (_: Throwable) {
            false
        }
        if (wentHome) {
            Store.addBlocked(this)
            Diag.record(this, "blocked")
            EventBus.emit("optimizerBlocked")
            EventBus.emit("optimizerStatus")
        } else {
            Diag.record(this, "block_failed")
        }
    }

    override fun onInterrupt() {
        Diag.record(this, "blocker_interrupted")
    }

    override fun onDestroy() {
        Diag.record(this, "blocker_destroyed")
        super.onDestroy()
    }
}
