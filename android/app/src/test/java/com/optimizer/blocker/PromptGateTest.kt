package com.optimizer.blocker

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PromptGateTest {
    @Test
    fun firstForegroundEventIsAccepted() {
        assertTrue(PromptGate.isNewForeground("", "com.example.app"))
    }

    @Test
    fun repeatEventForSamePackageIsIgnored() {
        assertFalse(PromptGate.isNewForeground("com.example.app", "com.example.app"))
    }

    @Test
    fun switchingToAnotherPackageIsAccepted() {
        assertTrue(PromptGate.isNewForeground("com.example.a", "com.example.b"))
    }

    @Test
    fun blankPackageAndWhitespaceAreIgnored() {
        assertFalse(PromptGate.isNewForeground("com.example.a", "   "))
    }

    @Test
    fun surroundingWhitespaceDoesNotCreateANewForeground() {
        assertFalse(PromptGate.isNewForeground("com.example.app", " com.example.app "))
    }
}
