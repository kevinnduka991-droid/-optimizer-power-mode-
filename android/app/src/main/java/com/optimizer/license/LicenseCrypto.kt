package com.optimizer.license

import java.io.ByteArrayOutputStream
import java.security.KeyFactory
import java.security.MessageDigest
import java.security.PublicKey
import java.security.Signature
import java.security.spec.X509EncodedKeySpec

data class VerifiedEntitlement(
    val orderId: String,
    val keyFingerprint: String,
    val productId: String,
    val issuedAt: Long,
)

/**
 * Pure JVM-friendly helpers for the direct-APK licence token.
 *
 * Token shape: base64url(payload) + "." + base64url(DER ECDSA P-256 signature)
 * where the server signs the ASCII bytes of base64url(payload) with
 * SHA256withECDSA. Payload:
 *   v1|<orderId>|<deviceKeyFingerprint>|<productId>|paid|<issuedAtSec>
 *
 * The fingerprint is SHA-256 of the Android Keystore public key (X.509 SPKI
 * DER). Reinstalling destroys that Keystore key, so an old token no longer
 * matches the new install's fingerprint.
 */
object LicenseCrypto {
    private const val ALPHABET =
        "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
    private val DECODE = IntArray(128) { -1 }.apply {
        for (i in 0 until 64) {
            this[ALPHABET[i].code] = i
        }
        // Accept URL-safe base64 as well as standard base64.
        this['-'.code] = 62
        this['_'.code] = 63
    }
    private val ORDER_ID = Regex(
        "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$",
    )
    private val FINGERPRINT = Regex("^[0-9a-f]{64}$")
    private const val VERSION = "v1"
    private const val PAID = "paid"

    /**
     * Decode standard or URL-safe base64, padded or unpadded. Returns null on
     * malformed input. Written in pure Kotlin so it works on API 24 (where
     * java.util.Base64 does not exist) and in JVM unit tests.
     */
    fun decodeBase64(input: String): ByteArray? {
        if (input.isEmpty()) {
            return ByteArray(0)
        }
        if (input.length > 8192) {
            return null
        }
        val out = ByteArrayOutputStream(input.length * 3 / 4 + 3)
        var buffer = 0
        var bits = 0
        var padding = 0
        for (ch in input) {
            if (ch == '=') {
                padding++
                if (padding > 2) {
                    return null
                }
                continue
            }
            if (padding > 0) {
                return null
            }
            val code = ch.code
            if (code < 0 || code >= 128) {
                return null
            }
            val value = DECODE[code]
            if (value < 0) {
                return null
            }
            buffer = (buffer shl 6) or value
            bits += 6
            if (bits >= 8) {
                bits -= 8
                out.write((buffer shr bits) and 0xFF)
            }
        }
        // A leftover of 6 bits means an impossible base64 length (1 mod 4).
        if (bits >= 6) {
            return null
        }
        return out.toByteArray()
    }

    fun fingerprintHex(publicKeyDer: ByteArray): String {
        val digest = MessageDigest.getInstance("SHA-256").digest(publicKeyDer)
        val hex = CharArray(digest.size * 2)
        val digits = "0123456789abcdef"
        for (i in digest.indices) {
            val value = digest[i].toInt() and 0xFF
            hex[i * 2] = digits[value ushr 4]
            hex[i * 2 + 1] = digits[value and 0x0F]
        }
        return String(hex)
    }

    private fun parsePublicKey(publicKeyB64: String): PublicKey? {
        val der = decodeBase64(publicKeyB64.trim()) ?: return null
        return try {
            KeyFactory.getInstance("EC").generatePublic(X509EncodedKeySpec(der))
        } catch (_: Throwable) {
            null
        }
    }

    fun verifyToken(
        token: String,
        serverPublicKeyB64: String,
        expectedFingerprint: String,
        expectedProductId: String,
    ): VerifiedEntitlement? {
        if (token.isBlank() || token.length > 2048) {
            return null
        }
        val dot = token.indexOf('.')
        if (dot <= 0 || dot != token.lastIndexOf('.') || dot >= token.length - 1) {
            return null
        }
        val payloadPart = token.substring(0, dot)
        val signaturePart = token.substring(dot + 1)
        val signatureBytes = decodeBase64(signaturePart) ?: return null
        val payloadBytes = decodeBase64(payloadPart) ?: return null
        val publicKey = parsePublicKey(serverPublicKeyB64) ?: return null
        val signatureOk = try {
            val verifier = Signature.getInstance("SHA256withECDSA")
            verifier.initVerify(publicKey)
            verifier.update(payloadPart.toByteArray(Charsets.US_ASCII))
            verifier.verify(signatureBytes)
        } catch (_: Throwable) {
            false
        }
        if (!signatureOk) {
            return null
        }
        val payload = String(payloadBytes, Charsets.UTF_8)
        val parts = payload.split('|')
        if (parts.size != 6) {
            return null
        }
        val version = parts[0]
        val orderId = parts[1]
        val fingerprint = parts[2]
        val productId = parts[3]
        val status = parts[4]
        val issuedAt = parts[5].toLongOrNull()
        if (
            version != VERSION ||
            !ORDER_ID.matches(orderId) ||
            !FINGERPRINT.matches(fingerprint) ||
            productId != expectedProductId ||
            status != PAID ||
            issuedAt == null ||
            issuedAt <= 0L
        ) {
            return null
        }
        if (expectedFingerprint.isBlank() || fingerprint != expectedFingerprint) {
            return null
        }
        return VerifiedEntitlement(
            orderId = orderId,
            keyFingerprint = fingerprint,
            productId = productId,
            issuedAt = issuedAt,
        )
    }
}
