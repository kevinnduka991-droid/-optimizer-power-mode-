package com.optimizer

import android.app.Activity
import android.app.Application
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.util.Log
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeHost
import com.facebook.react.ReactPackage
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.facebook.react.defaults.DefaultReactNativeHost
import com.facebook.react.soloader.OpenSourceMergedSoMapping
import com.facebook.soloader.SoLoader

class MainApplication : Application(), ReactApplication {

    @Volatile
    private var startedActivities = 0

    override val reactNativeHost: ReactNativeHost =
        object : DefaultReactNativeHost(this) {
            override fun getPackages(): List<ReactPackage> =
                try {
                    PackageList(this).packages.apply {
                        add(OptimizerPackage())
                    }
                } catch (_: Throwable) {
                    listOf(OptimizerPackage())
                }

            override fun getJSMainModuleName(): String = "index"

            override fun getUseDeveloperSupport(): Boolean = BuildConfig.DEBUG

            override val isNewArchEnabled: Boolean = BuildConfig.IS_NEW_ARCHITECTURE_ENABLED
            override val isHermesEnabled: Boolean = BuildConfig.IS_HERMES_ENABLED
        }

    override val reactHost: ReactHost by lazy(LazyThreadSafetyMode.SYNCHRONIZED) {
        getDefaultReactHost(applicationContext, reactNativeHost)
    }

    override fun onCreate() {
        super.onCreate()
        registerActivityLifecycleCallbacks(object : ActivityLifecycleCallbacks {
            override fun onActivityCreated(activity: Activity, savedInstanceState: Bundle?) {}
            override fun onActivityStarted(activity: Activity) {
                if (activity !is CrashActivity) {
                    startedActivities++
                }
            }
            override fun onActivityResumed(activity: Activity) {}
            override fun onActivityPaused(activity: Activity) {}
            override fun onActivityStopped(activity: Activity) {
                if (activity !is CrashActivity) {
                    startedActivities = (startedActivities - 1).coerceAtLeast(0)
                }
            }
            override fun onActivitySaveInstanceState(activity: Activity, outState: Bundle) {}
            override fun onActivityDestroyed(activity: Activity) {}
        })
        val processName = currentProcessName()
        try {
            val previous = Thread.getDefaultUncaughtExceptionHandler()
            Thread.setDefaultUncaughtExceptionHandler { thread, error ->
                // Only show the crash screen when one of our own activities is
                // actually in front of the user. A crash in a background
                // service must never pull a full-screen task over another app.
                val appVisible = startedActivities > 0
                try {
                    Diag.recordCrash(this, error)
                } catch (_: Throwable) {
                }
                if (appVisible) {
                    try {
                        val intent = Intent(this, CrashActivity::class.java)
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
                        intent.putExtra("msg", Log.getStackTraceString(error).take(4000))
                        startActivity(intent)
                    } catch (_: Throwable) {
                    }
                    try {
                        previous?.uncaughtException(thread, error)
                    } catch (_: Throwable) {
                    }
                } else {
                    // Background crash: record it and die quietly. Deliberately
                    // skip the system crash dialog and never open an activity.
                    try {
                        Log.e("Optimizer", "Background crash", error)
                    } catch (_: Throwable) {
                    }
                }
                try { android.os.Process.killProcess(android.os.Process.myPid()) } catch (_: Throwable) {}
                try { kotlin.system.exitProcess(10) } catch (_: Throwable) {}
            }
        } catch (_: Throwable) {
        }
        if (processName.endsWith(":crash")) {
            // CrashActivity is a plain view; do not load React Native native
            // libraries in the crash viewer process.
            return
        }
        try {
            SoLoader.init(this, OpenSourceMergedSoMapping)
        } catch (t: Throwable) {
            try { Diag.recordCrash(this, t) } catch (_: Throwable) {}
            try { Log.e("Optimizer", "SoLoader merged init failed, retrying", t) } catch (_: Throwable) {}
            try {
                SoLoader.init(this, false)
            } catch (inner: Throwable) {
                try { Diag.recordCrash(this, inner) } catch (_: Throwable) {}
                try { Log.e("Optimizer", "SoLoader init failed", inner) } catch (_: Throwable) {}
            }
        }
        // New architecture is disabled for this app; do not load it.
    }

    private fun currentProcessName(): String {
        return try {
            if (Build.VERSION.SDK_INT >= 28) {
                Application.getProcessName()
            } else {
                java.io.File("/proc/self/cmdline").readText().trimEnd('\u0000')
            }
        } catch (_: Throwable) {
            ""
        }
    }
}
