package com.optimizer.blocker

import android.accessibilityservice.AccessibilityService
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.SystemClock
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import com.optimizer.Diag
import com.optimizer.EventBus
import com.optimizer.Store
import com.optimizer.power.AutoStartController
import com.optimizer.power.UsagePolicy

/**
 * Optional v8 strict app governor.
 *
 * Safe mode is the default: unless the user turns Strict mode on in the app,
 * this service never prompts or blocks app launches. Even when bound, it only
 * records recent-use timestamps locally until Strict mode is enabled.
 *
 * In Strict mode, while Power Mode is active and prompts are not paused, an
 * app opened or allowed within the last 30 minutes opens normally. Any other
 * app gets an accessibility overlay asking Allow / Keep optimised. Keep
 * optimised sends it Home. It reads only the package name of the window that
 * just came forward, cannot retrieve window content (see
 * accessibility_service_config.xml), and never writes a package name to the
 * diagnostic log.
 */
class BlockerService : AccessibilityService() {
    private var lastBlockAt = 0L
    private var lastBlockedPackage = ""
    private var promptPackage = ""
    private var promptShownAt = 0L
    private var lastForegroundPackage = ""
    private var promptView: View? = null
    private var windowManager: WindowManager? = null
    private var screenReceiverRegistered = false

    private val screenReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            when (intent?.action) {
                Intent.ACTION_SCREEN_OFF -> {
                    if (promptView != null) {
                        dismissPrompt()
                        Diag.record(this@BlockerService, "prompt_dismissed_screen_off")
                    }
                }
                ACTION_BLOCKER_STATE_CHANGED -> {
                    if (promptView != null) {
                        dismissPrompt()
                        Diag.record(this@BlockerService, "prompt_dismissed_mode_change")
                    }
                }
            }
        }
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        try {
            // A reconnected service must never inherit a stale overlay.
            dismissPrompt()
            lastForegroundPackage = ""
            windowManager = getSystemService(Context.WINDOW_SERVICE) as? WindowManager
            try {
                val filter = IntentFilter(Intent.ACTION_SCREEN_OFF)
                filter.addAction(ACTION_BLOCKER_STATE_CHANGED)
                if (Build.VERSION.SDK_INT >= 33) {
                    // Protected system broadcast; EXPORTED guarantees delivery.
                    registerReceiver(screenReceiver, filter, Context.RECEIVER_EXPORTED)
                } else {
                    @Suppress("DEPRECATION")
                    registerReceiver(screenReceiver, filter)
                }
                screenReceiverRegistered = true
            } catch (_: Throwable) {
                Diag.record(this, "screen_listener_failed")
            }
            Diag.record(this, "blocker_connected")
            EventBus.emit("optimizerStatus")
            try {
                AutoStartController.sync(this)
            } catch (_: Throwable) {
                Diag.record(this, "watcher_sync_failed")
            }
        } catch (_: Throwable) {
            Diag.record(this, "blocker_connect_failed")
        }
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        try {
            handleAccessibilityEvent(event ?: return)
        } catch (_: Throwable) {
            Diag.record(this, "blocker_event_failed")
            try {
                dismissPrompt()
            } catch (_: Throwable) {
                // Never let cleanup of a failed event crash the service.
            }
        }
    }

    private fun handleAccessibilityEvent(current: AccessibilityEvent) {
        if (current.eventType != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) {
            return
        }
        val packageName = current.packageName?.toString()?.trim().orEmpty()
        if (packageName.isEmpty()) {
            return
        }

        // Keyboards, System UI and permission dialogs can emit window events
        // above the app. They must never dismiss an open prompt or be tracked.
        if (AppCatalog.isSystemOverlay(this, packageName)) {
            return
        }

        // Home, Optimizer itself, Settings, dialer, SMS and call UI stay usable.
        if (packageName == this.packageName) {
            // Adding our own accessibility overlay can occasionally emit a
            // window event for this package. Do not let that dismiss a prompt
            // that was just shown.
            if (promptView != null &&
                SystemClock.uptimeMillis() - promptShownAt < 900L
            ) {
                return
            }
            dismissPrompt()
            lastForegroundPackage = packageName
            return
        }
        if (AppCatalog.isLauncher(this, packageName) ||
            AppCatalog.isAlwaysAllowed(this, packageName)
        ) {
            dismissPrompt()
            lastForegroundPackage = packageName
            return
        }

        // Ignore non-launchable system components.
        if (!AppCatalog.isLaunchable(this, packageName)) {
            return
        }

        // A repeated window event for the app already on screen (screen on,
        // system dialog closing, in-app window change) is not a new launch.
        if (!PromptGate.isNewForeground(lastForegroundPackage, packageName)) {
            return
        }
        lastForegroundPackage = packageName
        val now = System.currentTimeMillis()

        // Safe default: unless the user explicitly opted into Strict mode
        // and has not paused prompts, never intercept app launches.
        val strictActive = StrictModePolicy.shouldGovern(
            active = Store.isActive(this),
            strictEnabled = Store.isStrictModeEnabled(this),
            pausedUntil = Store.blockerPausedUntil(this),
            now = now,
        )
        if (!strictActive) {
            dismissPrompt()
            Store.noteAppUsed(this, packageName, now)
            return
        }

        // Opening an app refreshes its 30-minute window.
        if (Store.isRecent(this, packageName, now)) {
            if (promptPackage != packageName) {
                dismissPrompt()
            }
            Store.noteAppUsed(this, packageName, now)
            return
        }

        // Already asking about this package; ignore redirect/splash events.
        if (promptPackage == packageName && promptView != null) {
            return
        }

        // Just denied this package; Home is on its way. Do not ask twice.
        val uptime = SystemClock.uptimeMillis()
        if (packageName == lastBlockedPackage && uptime - lastBlockAt < 1_500L) {
            return
        }

        // A different unused app came forward; replace the old prompt.
        if (promptView != null) {
            dismissPrompt()
        }

        Diag.record(this, "prompt_needed")
        showPrompt(packageName)
    }

    // ------------------------------------------------------------- prompt UI
    private fun showPrompt(packageName: String) {
        val wm = windowManager ?: run {
            Diag.record(this, "prompt_failed")
            blockWithoutPrompt(packageName)
            return
        }
        val root = try {
            buildPromptView(packageName)
        } catch (_: Throwable) {
            Diag.record(this, "prompt_failed")
            blockWithoutPrompt(packageName)
            return
        }
        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.MATCH_PARENT,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
            WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN or
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT,
        )
        try {
            wm.addView(root, params)
            promptPackage = packageName
            promptShownAt = SystemClock.uptimeMillis()
            promptView = root
            Diag.record(this, "prompt_shown")
        } catch (_: Throwable) {
            promptPackage = ""
            promptView = null
            Diag.record(this, "prompt_failed")
            blockWithoutPrompt(packageName)
        }
    }

    private fun allowPrompt() {
        val packageName = promptPackage
        if (packageName.isEmpty()) {
            return
        }
        Store.noteAppUsed(this, packageName, System.currentTimeMillis())
        dismissPrompt()
        Diag.record(this, "prompt_allowed")
        EventBus.emit("optimizerStatus")
    }

    private fun denyPrompt() {
        val packageName = promptPackage
        dismissPrompt()
        if (packageName.isEmpty()) {
            return
        }
        blockWithoutPrompt(packageName)
    }

    private fun blockWithoutPrompt(packageName: String) {
        lastBlockAt = SystemClock.uptimeMillis()
        lastBlockedPackage = packageName
        val wentHome = try {
            performGlobalAction(GLOBAL_ACTION_HOME)
        } catch (_: Throwable) {
            false
        }
        if (wentHome) {
            // Home usually moves the foreground to the launcher. Clear the
            // package here too so a missed launcher event cannot suppress the
            // prompt the next time this app is opened.
            lastForegroundPackage = ""
            Store.addBlocked(this)
            Diag.record(this, "blocked")
            EventBus.emit("optimizerBlocked")
            EventBus.emit("optimizerStatus")
        } else {
            Diag.record(this, "block_failed")
        }
    }

    private fun dismissPrompt() {
        val view = promptView
        promptView = null
        promptPackage = ""
        if (view != null) {
            try {
                windowManager?.removeView(view)
            } catch (_: Throwable) {
                // Window already gone.
            }
        }
    }

    private fun buildPromptView(packageName: String): View {
        val pm = packageManager
        var appLabel = "This app"
        var icon: android.graphics.drawable.Drawable? = null
        try {
            val info = pm.getApplicationInfo(packageName, 0)
            appLabel = pm.getApplicationLabel(info)?.toString()?.trim().orEmpty()
            if (appLabel.isEmpty()) {
                appLabel = "This app"
            }
            icon = pm.getApplicationIcon(info)
        } catch (_: Throwable) {
            // Keep the generic label.
        }

        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.argb(210, 7, 9, 7))
            setPadding(dpInt(24f), dpInt(24f), dpInt(24f), dpInt(24f))
            isClickable = true
            setOnClickListener { }
        }

        val card = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER_HORIZONTAL
            setPadding(dpInt(22f), dpInt(24f), dpInt(22f), dpInt(22f))
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = dp(24f)
                setColor(Color.parseColor("#10130F"))
                setStroke(dpInt(1f), Color.parseColor("#3A4234"))
            }
        }

        if (icon != null) {
            val iconFrame = FrameLayout(this).apply {
                background = GradientDrawable().apply {
                    shape = GradientDrawable.RECTANGLE
                    cornerRadius = dp(16f)
                    setColor(Color.parseColor("#171B15"))
                }
            }
            val image = ImageView(this).apply {
                setImageDrawable(icon)
                scaleType = ImageView.ScaleType.FIT_CENTER
                setPadding(dpInt(8f), dpInt(8f), dpInt(8f), dpInt(8f))
            }
            iconFrame.addView(image, FrameLayout.LayoutParams(dpInt(64f), dpInt(64f)))
            val iconParams = LinearLayout.LayoutParams(dpInt(64f), dpInt(64f)).apply {
                gravity = Gravity.CENTER_HORIZONTAL
                bottomMargin = dpInt(14f)
            }
            card.addView(iconFrame, iconParams)
        }

        val eyebrow = TextView(this).apply {
            text = "POWER MODE"
            setTextColor(Color.parseColor("#C9FF3D"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 10f)
            typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
            letterSpacing = 0.16f
            gravity = Gravity.CENTER
        }
        card.addView(eyebrow, LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
        ))

        val title = TextView(this).apply {
            text = appLabel
            setTextColor(Color.parseColor("#F1F5E9"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 25f)
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            gravity = Gravity.CENTER
            maxLines = 2
        }
        val titleParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply { topMargin = dpInt(10f) }
        card.addView(title, titleParams)

        val body = TextView(this).apply {
            text = "Not opened in the last ${UsagePolicy.WINDOW_MINUTES} minutes.\n" +
                "Allow lets it open for ${UsagePolicy.WINDOW_MINUTES} minutes.\n" +
                "Keep optimised sends it Home to save battery."
            setTextColor(Color.parseColor("#C5CCBC"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            gravity = Gravity.CENTER
            setLineSpacing(dp(3f), 1f)
        }
        val bodyParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply { topMargin = dpInt(10f) }
        card.addView(body, bodyParams)

        val allow = TextView(this).apply {
            text = "ALLOW FOR ${UsagePolicy.WINDOW_MINUTES} MIN"
            contentDescription = "Allow for ${UsagePolicy.WINDOW_MINUTES} minutes"
            setTextColor(Color.parseColor("#070907"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
            typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
            letterSpacing = 0.08f
            gravity = Gravity.CENTER
            isClickable = true
            setPadding(dpInt(16f), dpInt(15f), dpInt(16f), dpInt(15f))
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = dp(999f)
                setColor(Color.parseColor("#C9FF3D"))
            }
            setOnClickListener { allowPrompt() }
        }
        val allowParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply { topMargin = dpInt(22f) }
        card.addView(allow, allowParams)

        val deny = TextView(this).apply {
            text = "KEEP OPTIMISED"
            contentDescription = "Keep optimised, send Home"
            setTextColor(Color.parseColor("#FF6B2C"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12.5f)
            typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
            letterSpacing = 0.08f
            gravity = Gravity.CENTER
            isClickable = true
            setPadding(dpInt(16f), dpInt(15f), dpInt(16f), dpInt(15f))
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = dp(999f)
                setColor(Color.TRANSPARENT)
                setStroke(dpInt(1f), Color.parseColor("#FF6B2C"))
            }
            setOnClickListener { denyPrompt() }
        }
        val denyParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply { topMargin = dpInt(10f) }
        card.addView(deny, denyParams)

        val note = TextView(this).apply {
            text = "Reopen the app anytime to Allow. It asks again after ${UsagePolicy.WINDOW_MINUTES} minutes of rest."
            setTextColor(Color.parseColor("#858D7C"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
            gravity = Gravity.CENTER
        }
        val noteParams = LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT,
            LinearLayout.LayoutParams.WRAP_CONTENT,
        ).apply { topMargin = dpInt(14f) }
        card.addView(note, noteParams)

        root.addView(
            card,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER,
            ),
        )
        return root
    }

    private fun dp(value: Float): Float = value * resources.displayMetrics.density

    private fun dpInt(value: Float): Int = dp(value).toInt().coerceAtLeast(1)

    override fun onInterrupt() {
        Diag.record(this, "blocker_interrupted")
        dismissPrompt()
    }

    override fun onDestroy() {
        dismissPrompt()
        if (screenReceiverRegistered) {
            try {
                unregisterReceiver(screenReceiver)
            } catch (_: Throwable) {
                // Already unregistered during teardown.
            }
            screenReceiverRegistered = false
        }
        // Safe mode keeps the 30% watcher running without accessibility, so
        // tearing the service down must not stop PowerService.
        Diag.record(this, "blocker_destroyed")
        super.onDestroy()
    }

    companion object {
        /** Sent when Strict mode or the temporary prompt pause changes. */
        const val ACTION_BLOCKER_STATE_CHANGED = "com.optimizer.action.BLOCKER_STATE_CHANGED"
    }
}
