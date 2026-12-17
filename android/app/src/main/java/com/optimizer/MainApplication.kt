package com.optimizer

import android.app.Application
import android.util.Log
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.ReactNativeHost
import com.facebook.react.ReactPackage
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost
import com.facebook.react.defaults.DefaultReactNativeHost
import com.facebook.soloader.SoLoader

class MainApplication : Application(), ReactApplication {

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

    override val reactHost: ReactHost
        get() = getDefaultReactHost(applicationContext, reactNativeHost)

    override fun onCreate() {
        super.onCreate()
        try {
            val previous = Thread.getDefaultUncaughtExceptionHandler()
            Thread.setDefaultUncaughtExceptionHandler { thread, error ->
                try {
                    Diag.recordCrash(this, error)
                } catch (_: Throwable) {
                }
                try {
                    val intent = android.content.Intent(this, CrashActivity::class.java)
                    intent.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK or android.content.Intent.FLAG_ACTIVITY_CLEAR_TASK)
                    intent.putExtra("msg", android.util.Log.getStackTraceString(error).take(4000))
                    startActivity(intent)
                } catch (_: Throwable) {
                }
                try {
                    previous?.uncaughtException(thread, error)
                } catch (_: Throwable) {
                }
                try { android.os.Process.killProcess(android.os.Process.myPid()) } catch (_: Throwable) {}
                try { kotlin.system.exitProcess(10) } catch (_: Throwable) {}
            }
        } catch (_: Throwable) {
        }
        // Use the safest init path. OpenSourceMergedSoMapping can cause native
        // crashes on some devices/ABI mixes; the plain init is slower but reliable.
        try {
            SoLoader.init(this, false)
        } catch (t: Throwable) {
            try { Diag.recordCrash(this, t) } catch (_: Throwable) {}
            try { Log.e("Optimizer", "SoLoader init failed", t) } catch (_: Throwable) {}
        }
        // New architecture is disabled for this app; do not load it.
    }
}
