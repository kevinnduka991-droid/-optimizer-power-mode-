package com.optimizer

/**
 * Small in-process bridge from the long-lived services back to the React
 * Native module. No context is held, so there is nothing to leak.
 */
object EventBus {
    @Volatile
    private var listener: ((String) -> Unit)? = null

    fun attach(callback: (String) -> Unit) {
        listener = callback
    }

    fun detach() {
        listener = null
    }

    fun emit(event: String) {
        val current = listener ?: return
        try {
            current(event)
        } catch (_: Throwable) {
            // A dead JS context must not break a running session.
        }
    }
}
