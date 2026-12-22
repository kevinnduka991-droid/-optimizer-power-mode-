package com.optimizer.license

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test

class LicenseCryptoTest {
    // Generated with backend/licensing.mjs issueEntitlementToken using a
    // throw-away EC P-256 key pair. No real signing key is stored here.
    private val serverPublicKey =
        "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAECBGLMeJmk5XaRZHJdC5YsfTv1IMfDx3k8NCfuGlpjesgEU+K8VmDjXs6Wc7unaRPkeDVvUNs0uUS5CNySBqWnQ=="
    private val token =
        "djF8MTIzNDU2NzgtMTIzNC00MjM0LTgyMzQtMTIzNDU2Nzg5YWJjfDAxMjM0NTY3ODlhYmNkZWYwMTIzNDU2Nzg5YWJjZGVmMDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWZ8cXVpY2tyZWNoYXJnZV9saWZldGltZXxwYWlkfDE4MDAwMDAwMDA.MEUCIQCJjt14pXsMDx1W0LNzNmPO_-5lSrOZTA2goPyUaDZf6AIgTFvb2cFGFEg6p-htwVQBt_w5KHA9CctHESBlyfrvkxY"
    private val fingerprint =
        "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
    private val orderId = "12345678-1234-4234-8234-123456789abc"
    private val productId = "quickrecharge_lifetime"

    @Test
    fun validTokenVerifiesAndBindsOrderAndDevice() {
        val verified = LicenseCrypto.verifyToken(
            token,
            serverPublicKey,
            fingerprint,
            productId,
        )
        assertNotNull(verified)
        assertEquals(orderId, verified!!.orderId)
        assertEquals(fingerprint, verified.keyFingerprint)
        assertEquals(productId, verified.productId)
        assertEquals(1800000000L, verified.issuedAt)
    }

    @Test
    fun tokenIsRejectedForDifferentDeviceFingerprint() {
        val other = "f".repeat(64)
        assertNull(
            LicenseCrypto.verifyToken(token, serverPublicKey, other, productId),
        )
    }

    @Test
    fun tokenIsRejectedForDifferentProductOrServerKey() {
        assertNull(
            LicenseCrypto.verifyToken(token, serverPublicKey, fingerprint, "other_product"),
        )
        val otherKey = LicenseCrypto.decodeBase64(serverPublicKey)!!.reversedArray()
        val otherKeyB64 = java.util.Base64.getEncoder().encodeToString(otherKey)
        assertNull(
            LicenseCrypto.verifyToken(token, otherKeyB64, fingerprint, productId),
        )
    }

    @Test
    fun tamperedOrMalformedTokenIsRejected() {
        val brokenSignature = token.dropLast(1) + if (token.endsWith("A")) "B" else "A"
        assertNull(
            LicenseCrypto.verifyToken(brokenSignature, serverPublicKey, fingerprint, productId),
        )
        assertNull(LicenseCrypto.verifyToken("not-a-token", serverPublicKey, fingerprint, productId))
        assertNull(LicenseCrypto.verifyToken("", serverPublicKey, fingerprint, productId))
        val parts = token.split(".")
        val tamperedPayload = parts[0].dropLast(1) + "x." + parts[1]
        assertNull(
            LicenseCrypto.verifyToken(tamperedPayload, serverPublicKey, fingerprint, productId),
        )
    }

    @Test
    fun base64DecoderHandlesPaddingAndUrlSafeAlphabet() {
        assertArrayEquals("a".toByteArray(), LicenseCrypto.decodeBase64("YQ=="))
        assertArrayEquals("a".toByteArray(), LicenseCrypto.decodeBase64("YQ"))
        assertArrayEquals(
            byteArrayOf(0xFB.toByte(), 0xFF.toByte()),
            LicenseCrypto.decodeBase64("-_8"),
        )
        assertNull(LicenseCrypto.decodeBase64("a"))
        assertNull(LicenseCrypto.decodeBase64("YQ==="))
        assertNull(LicenseCrypto.decodeBase64("Y Q=="))
    }

    @Test
    fun fingerprintMatchesSha256HexOfDeviceKey() {
        val der = LicenseCrypto.decodeBase64(serverPublicKey)!!
        val expected = java.security.MessageDigest.getInstance("SHA-256")
            .digest(der)
            .joinToString("") { "%02x".format(it) }
        assertEquals(expected, LicenseCrypto.fingerprintHex(der))
    }
}
