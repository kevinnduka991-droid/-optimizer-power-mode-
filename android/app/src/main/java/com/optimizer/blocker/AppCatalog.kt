package com.optimizer.blocker

import android.accessibilityservice.AccessibilityServiceInfo
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.Drawable
import android.os.Build
import android.provider.Settings
import android.util.Base64
import android.view.accessibility.AccessibilityManager
import android.view.inputmethod.InputMethodManager
import java.io.ByteArrayOutputStream

data class AppInfo(
    val packageName: String,
    val label: String,
    val icon: String?,
)

object AppCatalog {
    private const val ICON_SIZE = 72
    private const val CACHE_MS = 60_000L
    private val lock = Any()

    @Volatile
    private var allowedCache: Pair<Long, Set<String>>? = null

    @Volatile
    private var launchableCache: Pair<Long, Set<String>>? = null

    @Volatile
    private var launcherCache: Pair<Long, String>? = null

    /**
     * Only launchable apps: no QUERY_ALL_PACKAGES, no access to private data.
     */
    fun launchableApps(context: Context): List<AppInfo> {
        val pm = context.packageManager
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val resolved = try {
            if (Build.VERSION.SDK_INT >= 33) {
                pm.queryIntentActivities(intent, PackageManager.ResolveInfoFlags.of(0L))
            } else {
                @Suppress("DEPRECATION")
                pm.queryIntentActivities(intent, 0)
            }
        } catch (_: Throwable) {
            emptyList()
        }

        val seen = HashSet<String>(resolved.size)
        val apps = ArrayList<AppInfo>(resolved.size)
        for (info in resolved) {
            val activity = info.activityInfo ?: continue
            val pkg = activity.packageName ?: continue
            if (pkg == context.packageName || pkg.isBlank() || !seen.add(pkg)) {
                continue
            }
            val label = try {
                info.loadLabel(pm)?.toString()?.trim().orEmpty()
            } catch (_: Throwable) {
                ""
            }
            val icon = try {
                drawableToDataUri(info.loadIcon(pm))
            } catch (_: Throwable) {
                null
            }
            apps.add(
                AppInfo(
                    packageName = pkg,
                    label = label.ifEmpty { pkg },
                    icon = icon,
                ),
            )
        }
        apps.sortBy { it.label.lowercase() }
        return apps.take(400)
    }

    /** True only for packages with a launcher icon (normal user apps). */
    fun isLaunchable(context: Context, packageName: String): Boolean {
        if (packageName.isBlank()) {
            return false
        }
        val now = System.currentTimeMillis()
        val cached = launchableCache
        if (cached != null && now - cached.first < CACHE_MS) {
            return cached.second.contains(packageName)
        }
        synchronized(lock) {
            val again = launchableCache
            if (again != null && now - again.first < CACHE_MS) {
                return again.second.contains(packageName)
            }
            val set = buildLaunchableSet(context)
            launchableCache = now to set
            return set.contains(packageName)
        }
    }

    private fun buildLaunchableSet(context: Context): Set<String> {
        val pm = context.packageManager
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val resolved = try {
            if (Build.VERSION.SDK_INT >= 33) {
                pm.queryIntentActivities(intent, PackageManager.ResolveInfoFlags.of(0L))
            } else {
                @Suppress("DEPRECATION")
                pm.queryIntentActivities(intent, 0)
            }
        } catch (_: Throwable) {
            emptyList()
        }
        val out = HashSet<String>(resolved.size)
        for (info in resolved) {
            info.activityInfo?.packageName?.takeIf { it.isNotBlank() }?.let(out::add)
        }
        return out
    }

    /** Input methods, System UI and permission dialogs can appear over apps. */
    fun isSystemOverlay(context: Context, packageName: String): Boolean {
        if (packageName.isBlank()) {
            return true
        }
        if (packageName == "android" || packageName == "com.android.systemui") {
            return true
        }
        if (packageName == "com.android.permissioncontroller" ||
            packageName == "com.google.android.permissioncontroller" ||
            packageName == "com.android.packageinstaller" ||
            packageName == "com.google.android.packageinstaller"
        ) {
            return true
        }
        return isInputMethod(context, packageName)
    }

    private fun isInputMethod(context: Context, packageName: String): Boolean {
        try {
            val imm = context.getSystemService(Context.INPUT_METHOD_SERVICE)
                as? InputMethodManager
            if (imm?.enabledInputMethodList?.any { it.packageName == packageName } == true) {
                return true
            }
        } catch (_: Throwable) {
            // Fall through to the secure default.
        }
        return try {
            val defaultIme = Settings.Secure.getString(
                context.contentResolver,
                Settings.Secure.DEFAULT_INPUT_METHOD,
            )
            defaultIme?.substringBefore('/') == packageName
        } catch (_: Throwable) {
            false
        }
    }

    fun isLauncher(context: Context, packageName: String): Boolean {
        if (packageName.isBlank()) {
            return false
        }
        val now = System.currentTimeMillis()
        val cached = launcherCache
        if (cached != null && now - cached.first < CACHE_MS) {
            return cached.second == packageName
        }
        val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
        val resolved = resolveDefault(context, home).orEmpty()
        launcherCache = now to resolved
        return resolved == packageName
    }

    fun isAccessibilityEnabled(context: Context): Boolean {
        val expected = BlockerService::class.java.name
        // Trust Android's global accessibility switch first. The enabled-
        // services string can still list this component after a crash/reboot
        // while Android has turned accessibility off, which previously made
        // setup and diagnostics report the blocker ON even though it was not
        // bound.
        val manager = try {
            context.getSystemService(Context.ACCESSIBILITY_SERVICE) as? AccessibilityManager
        } catch (_: Throwable) {
            null
        }
        if (manager == null || !manager.isEnabled) {
            return false
        }
        val enabled = try {
            Settings.Secure.getString(
                context.contentResolver,
                Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES,
            ).orEmpty()
        } catch (_: Throwable) {
            ""
        }
        val matchesSetting = enabled
            .split(':')
            .filter { it.isNotBlank() }
            .any { component ->
                component.equals("${context.packageName}/$expected", true) ||
                    (component.startsWith(context.packageName) &&
                        component.endsWith(expected))
            }
        if (matchesSetting) {
            return true
        }
        return try {
            manager
                .getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)
                .any { service ->
                    val info = service.resolveInfo?.serviceInfo ?: return@any false
                    info.packageName == context.packageName &&
                        (info.name == expected || info.name.endsWith(".blocker.BlockerService"))
                }
        } catch (_: Throwable) {
            false
        }
    }

    /**
     * Apps that must keep working even when they are not on the list. This is
     * why calls, messages, the keyboard, the launcher and system dialogs work.
     */
    fun isAlwaysAllowed(context: Context, packageName: String): Boolean {
        if (packageName.isBlank()) {
            return true
        }
        if (packageName == context.packageName) {
            return true
        }
        return alwaysAllowedPackages(context).contains(packageName)
    }

    fun alwaysAllowedPackages(context: Context): Set<String> {
        val cached = allowedCache
        val now = System.currentTimeMillis()
        if (cached != null && now - cached.first < CACHE_MS) {
            return cached.second
        }
        synchronized(lock) {
            val again = allowedCache
            if (again != null && now - again.first < CACHE_MS) {
                return again.second
            }
            val set = buildAllowedSet(context)
            allowedCache = now to set
            return set
        }
    }

    private fun buildAllowedSet(context: Context): Set<String> {
        val pm = context.packageManager
        val out = HashSet<String>()

        out.add(context.packageName)
        out.add("android")
        out.add("com.android.systemui")
        out.add("com.android.settings")
        out.add("com.android.shell")
        out.add("com.android.permissioncontroller")
        out.add("com.google.android.permissioncontroller")
        out.add("com.android.packageinstaller")
        out.add("com.google.android.packageinstaller")
        out.add("com.android.documentsui")
        out.add("com.google.android.documentsui")
        out.add("com.android.phone")
        out.add("com.android.server.telecom")
        out.add("com.android.incallui")
        out.add("com.android.keyguard")
        out.add("com.google.android.setupwizard")
        out.add("com.android.launcher3")
        out.add("com.google.android.apps.nexuslauncher")
        out.add("com.sec.android.app.launcher")
        out.add("com.sec.android.app.launcher.launcher3")
        out.add("com.samsung.android.launcher")

        // Every installed launcher, not just the current default.
        try {
            val home = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
            val homes = if (Build.VERSION.SDK_INT >= 33) {
                pm.queryIntentActivities(home, PackageManager.ResolveInfoFlags.of(0L))
            } else {
                @Suppress("DEPRECATION")
                pm.queryIntentActivities(home, 0)
            }
            homes.forEach { out.add(it.activityInfo?.packageName.orEmpty()) }
        } catch (_: Throwable) {
            // Keep the static list.
        }

        resolveDefault(
            context,
            Intent(Intent.ACTION_DIAL, android.net.Uri.parse("tel:")),
        )?.let(out::add)
        resolveDefault(
            context,
            Intent(Intent.ACTION_SENDTO, android.net.Uri.parse("smsto:")),
        )?.let(out::add)
        resolveDefault(context, Intent(Intent.ACTION_VIEW, android.net.Uri.parse("tel:")))
            ?.let(out::add)

        try {
            val imm = context.getSystemService(Context.INPUT_METHOD_SERVICE)
                as? InputMethodManager
            imm?.enabledInputMethodList?.forEach { out.add(it.packageName) }
        } catch (_: Throwable) {
            // Fall through to the secure default.
        }
        try {
            val defaultIme = Settings.Secure.getString(
                context.contentResolver,
                Settings.Secure.DEFAULT_INPUT_METHOD,
            )
            defaultIme?.substringBefore('/')?.takeIf { it.isNotBlank() }?.let(out::add)
        } catch (_: Throwable) {
            // Non-fatal.
        }

        out.remove("")
        return out
    }

    private fun resolveDefault(context: Context, intent: Intent): String? {
        return try {
            val pm = context.packageManager
            val info = if (Build.VERSION.SDK_INT >= 33) {
                pm.resolveActivity(
                    intent,
                    PackageManager.ResolveInfoFlags.of(PackageManager.MATCH_DEFAULT_ONLY.toLong()),
                )
            } else {
                @Suppress("DEPRECATION")
                pm.resolveActivity(intent, PackageManager.MATCH_DEFAULT_ONLY)
            }
            info?.activityInfo?.packageName
        } catch (_: Throwable) {
            null
        }
    }

    private fun drawableToDataUri(drawable: Drawable?): String? {
        if (drawable == null) {
            return null
        }
        val bitmap = Bitmap.createBitmap(ICON_SIZE, ICON_SIZE, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        try {
            drawable.setBounds(0, 0, ICON_SIZE, ICON_SIZE)
            drawable.draw(canvas)
            val out = ByteArrayOutputStream()
            bitmap.compress(Bitmap.CompressFormat.PNG, 90, out)
            if (out.size() <= 0) {
                return null
            }
            val encoded = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
            return "data:image/png;base64,$encoded"
        } finally {
            bitmap.recycle()
        }
    }
}
