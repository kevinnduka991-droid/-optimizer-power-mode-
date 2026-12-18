package com.optimizer.blocker

/**
 * Foreground dedup rule for the accessibility service.
 *
 * Window-state events can repeat for the package already on screen (screen
 * on/off, system overlays, in-app dialogs). Only a switch to a different
 * package counts as a new app launch.
 */
object PromptGate {
    fun isNewForeground(previous: String?, next: String): Boolean {
        val clean = next.trim()
        return clean.isNotEmpty() && clean != previous
    }
}
