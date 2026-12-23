package com.optimizer.blocker

import android.app.PendingIntent
import android.content.Intent
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import com.optimizer.Diag
import com.optimizer.MainActivity
import com.optimizer.Store

/**
 * Quick Settings control for optional Strict app blocking.
 *
 * Safe mode is the default, so the tile only opens the app until Strict mode
 * and the accessibility service are both on. While strict blocking is active,
 * tapping toggles a 30-minute pause on unused-app prompts.
 */
class StrictBlockerTileService : TileService() {
    override fun onStartListening() {
        super.onStartListening()
        updateTile()
    }

    override fun onClick() {
        super.onClick()
        try {
            val strictReady = Store.isStrictModeEnabled(this) &&
                AppCatalog.isAccessibilityEnabled(this)
            if (!strictReady) {
                // Never enable aggressive blocking silently from the shade.
                openApp()
                updateTile()
                return
            }
            if (Store.isBlockerPaused(this)) {
                Store.setBlockerPausedUntil(this, 0L)
                Diag.record(this, "blocker_resumed_tile")
            } else {
                Store.setBlockerPausedUntil(
                    this,
                    StrictModePolicy.pauseUntil(System.currentTimeMillis()),
                )
                Diag.record(this, "blocker_paused_tile")
            }
            broadcastBlockerState()
            updateTile()
        } catch (_: Throwable) {
            Diag.record(this, "tile_click_failed")
        }
    }

    private fun updateTile() {
        val tile = qsTile ?: return
        try {
            val strictEnabled = Store.isStrictModeEnabled(this)
            val accessibilityOn = AppCatalog.isAccessibilityEnabled(this)
            val active = strictEnabled && accessibilityOn
            val paused = Store.isBlockerPaused(this)
            tile.label = when {
                !active -> "Strict off"
                paused -> "Prompts paused"
                else -> "Prompts on"
            }
            if (Build.VERSION.SDK_INT >= 29) {
                tile.subtitle = when {
                    !strictEnabled -> "Tap to open QuickRecharge"
                    !accessibilityOn -> "Accessibility off"
                    paused -> "Tap to resume"
                    else -> "Tap to pause 30m"
                }
            }
            tile.state = if (active && !paused) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
            tile.updateTile()
        } catch (_: Throwable) {
            Diag.record(this, "tile_update_failed")
        }
    }

    private fun openApp() {
        val open = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
        }
        if (Build.VERSION.SDK_INT >= 34) {
            val pending = PendingIntent.getActivity(
                this,
                0,
                open,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            startActivityAndCollapse(pending)
        } else {
            @Suppress("DEPRECATION")
            startActivityAndCollapse(open)
        }
    }

    private fun broadcastBlockerState() {
        try {
            sendBroadcast(
                Intent(BlockerService.ACTION_BLOCKER_STATE_CHANGED).setPackage(packageName),
            )
        } catch (_: Throwable) {
            // The next status refresh still updates the tile and notifications.
        }
    }
}
