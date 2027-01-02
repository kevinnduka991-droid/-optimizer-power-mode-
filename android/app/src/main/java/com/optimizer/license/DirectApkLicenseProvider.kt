package com.optimizer.license

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import com.optimizer.BuildConfig
import com.optimizer.Diag
import com.optimizer.Store
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.Signature
import java.security.spec.ECGenParameterSpec
import java.util.concurrent.Executors

/**
 * Direct-APK licence provider: web checkout + backend-verified device-bound
 * entitlement token.
 *
 * The provider is enabled only when a build supplies a licence backend URL
 * and the server's EC P-256 signing public key. Without both, LicenseManager
 * uses Google Play instead.
 *
 * The device private key lives in AndroidKeyStore, never leaves the phone and
 * is destroyed on uninstall. That makes "delete and re-download requires
 * payment" true by construction; clearing app data keeps the key, so Restore
 * purchase can reclaim a paid licence for this install.
 */
class DirectApkLicenseProvider private constructor(
    private val backendUrl: String,
    private val serverPublicKeyB64: String,
    private val priceLabelValue: String?,
) : LicenseProvider {
    override val id: String = "direct_apk"

    private val executor = Executors.newSingleThreadExecutor { runnable ->
        Thread(runnable, "qr-license").apply { isDaemon = true }
    }
    private val mainHandler = Handler(Looper.getMainLooper())

    override fun priceLabel(context: Context): String? = priceLabelValue

    override fun isAvailable(context: Context): Boolean = true

    override fun hasValidEntitlement(context: Context): Boolean {
        val token = try {
            Store.licenseEntitlement(context)
        } catch (_: Throwable) {
            return false
        }
        if (token.isBlank()) {
            return false
        }
        return try {
            val fingerprint = existingFingerprint() ?: return false
            LicenseCrypto.verifyToken(
                token = token,
                serverPublicKeyB64 = serverPublicKeyB64,
                expectedFingerprint = fingerprint,
                expectedProductId = PRODUCT_ID,
            ) != null
        } catch (_: Throwable) {
            false
        }
    }

    override fun purchase(context: Context, activity: Activity?, callback: (LicenseOutcome) -> Unit) {
        val appContext = context.applicationContext
        executor.execute {
            try {
                val pair = ensureKeyPair()
                val publicDer = pair.public.encoded
                val publicB64 = Base64.encodeToString(publicDer, Base64.NO_WRAP)
                val fingerprint = LicenseCrypto.fingerprintHex(publicDer)
                val body = JSONObject()
                    .put("productId", PRODUCT_ID)
                    .put("publicKey", publicB64)
                    .put("keyFingerprint", fingerprint)
                val response = postJson("/v1/checkout", body)
                val json = response.json
                if (response.status != 200 || json?.optBoolean("ok") != true) {
                    Diag.record(appContext, "license_checkout_failed")
                    val message = if (
                        response.status == 503 ||
                        response.errorCode == "provider_not_configured"
                    ) {
                        "Checkout is not connected yet. No charge was made."
                    } else {
                        "Could not start checkout (HTTP ${response.status}). No charge was made."
                    }
                    finish(callback, LicenseOutcome(unlocked = false, message = message))
                    return@execute
                }
                val checkoutUrl = json.optString("checkoutUrl", "")
                val uri = Uri.parse(checkoutUrl)
                val allowedScheme = uri.scheme == "https" ||
                    (
                        BuildConfig.DEBUG &&
                            uri.scheme == "http" &&
                            (
                                uri.host == "localhost" ||
                                    uri.host == "127.0.0.1" ||
                                    uri.host == "10.0.2.2"
                                )
                        )
                if (!allowedScheme || uri.host.isNullOrBlank()) {
                    Diag.record(appContext, "license_checkout_url_invalid")
                    finish(
                        callback,
                        LicenseOutcome(
                            unlocked = false,
                            message = "The licence server returned an unsafe checkout link. No charge was made.",
                        ),
                    )
                    return@execute
                }
                mainHandler.post {
                    try {
                        val intent = Intent(Intent.ACTION_VIEW, uri).apply {
                            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        }
                        appContext.startActivity(intent)
                        Diag.record(appContext, "license_checkout_opened")
                        callback(
                            LicenseOutcome(
                                unlocked = false,
                                message = "Checkout opened in your browser. After paying, return here and tap Restore purchase.",
                            ),
                        )
                    } catch (_: Throwable) {
                        Diag.record(appContext, "license_checkout_open_failed")
                        callback(
                            LicenseOutcome(
                                unlocked = false,
                                message = "Could not open the checkout page in a browser. No charge was made.",
                            ),
                        )
                    }
                }
            } catch (_: Throwable) {
                Diag.record(appContext, "license_checkout_failed")
                finish(
                    callback,
                    LicenseOutcome(
                        unlocked = false,
                        message = "Could not reach the licence server. Check your connection and try again. No charge was made.",
                    ),
                )
            }
        }
    }

    override fun restore(context: Context, callback: (LicenseOutcome) -> Unit) {
        val appContext = context.applicationContext
        executor.execute {
            try {
                val pair = ensureKeyPair()
                val publicDer = pair.public.encoded
                val publicB64 = Base64.encodeToString(publicDer, Base64.NO_WRAP)
                val fingerprint = LicenseCrypto.fingerprintHex(publicDer)
                val challengeRes = postJson(
                    "/v1/challenge",
                    JSONObject()
                        .put("publicKey", publicB64)
                        .put("keyFingerprint", fingerprint),
                )
                val challenge = challengeRes.json?.optString("challenge", "").orEmpty()
                if (challengeRes.status != 200 || challenge.isEmpty()) {
                    Diag.record(appContext, "license_challenge_failed")
                    finish(
                        callback,
                        LicenseOutcome(
                            unlocked = false,
                            message = "Could not start licence verification (HTTP ${challengeRes.status}). Try again shortly.",
                        ),
                    )
                    return@execute
                }
                val signature = Signature.getInstance("SHA256withECDSA")
                signature.initSign(pair.private)
                signature.update(challenge.toByteArray(Charsets.US_ASCII))
                val signatureB64 = Base64.encodeToString(signature.sign(), Base64.NO_WRAP)
                val claimRes = postJson(
                    "/v1/claim",
                    JSONObject()
                        .put("publicKey", publicB64)
                        .put("challenge", challenge)
                        .put("signature", signatureB64),
                )
                val json = claimRes.json
                if (claimRes.status == 200 && json?.optBoolean("unlocked") == true) {
                    val token = json.optString("token", "")
                    val verified = LicenseCrypto.verifyToken(
                        token = token,
                        serverPublicKeyB64 = serverPublicKeyB64,
                        expectedFingerprint = fingerprint,
                        expectedProductId = PRODUCT_ID,
                    )
                    if (verified == null) {
                        Diag.record(appContext, "license_claim_invalid")
                        finish(
                            callback,
                            LicenseOutcome(
                                unlocked = false,
                                message = "The licence server returned an invalid licence token. Nothing was unlocked.",
                            ),
                        )
                    } else {
                        Diag.record(appContext, "license_claim_verified")
                        finish(
                            callback,
                            LicenseOutcome(
                                unlocked = true,
                                message = "Licence verified and active on this device.",
                                entitlementToken = token,
                            ),
                        )
                    }
                    return@execute
                }
                when (claimRes.errorCode) {
                    "not_purchased" -> finish(
                        callback,
                        LicenseOutcome(
                            unlocked = false,
                            message = "No paid licence was found for this install. A reinstall or new download needs its own licence.",
                        ),
                    )
                    "revoked" -> {
                        Diag.record(appContext, "license_revoked")
                        finish(
                            callback,
                            LicenseOutcome(
                                unlocked = false,
                                message = "This licence was refunded or revoked. Power Mode is locked.",
                                revoke = true,
                            ),
                        )
                    }
                    "challenge_expired" -> finish(
                        callback,
                        LicenseOutcome(
                            unlocked = false,
                            message = "The licence check timed out. Tap Restore purchase again.",
                        ),
                    )
                    else -> {
                        Diag.record(appContext, "license_claim_failed")
                        finish(
                            callback,
                            LicenseOutcome(
                                unlocked = false,
                                message = "Could not verify the licence right now. Check your connection and try again.",
                            ),
                        )
                    }
                }
            } catch (_: Throwable) {
                Diag.record(appContext, "license_claim_failed")
                finish(
                    callback,
                    LicenseOutcome(
                        unlocked = false,
                        message = "Could not reach the licence server. Check your connection and try again.",
                    ),
                )
            }
        }
    }

    private fun finish(callback: (LicenseOutcome) -> Unit, outcome: LicenseOutcome) {
        mainHandler.post {
            try {
                callback(outcome)
            } catch (_: Throwable) {
                // The JS screen may have gone away; state is still safe.
            }
        }
    }

    private fun existingFingerprint(): String? {
        val der = existingPublicDer() ?: return null
        return LicenseCrypto.fingerprintHex(der)
    }

    private fun existingPublicDer(): ByteArray? {
        return try {
            val keyStore = KeyStore.getInstance("AndroidKeyStore")
            keyStore.load(null)
            val certificate = keyStore.getCertificate(ALIAS) ?: return null
            val encoded = certificate.publicKey.encoded ?: return null
            if (encoded.isEmpty()) null else encoded
        } catch (_: Throwable) {
            null
        }
    }

    private fun ensureKeyPair(): KeyPair {
        val keyStore = KeyStore.getInstance("AndroidKeyStore")
        keyStore.load(null)
        val existingKey = keyStore.getKey(ALIAS, null) as? PrivateKey
        val existingCertificate = keyStore.getCertificate(ALIAS)
        if (existingKey != null && existingCertificate != null) {
            return KeyPair(existingCertificate.publicKey, existingKey)
        }
        val generator = KeyPairGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_EC,
            "AndroidKeyStore",
        )
        val spec = KeyGenParameterSpec.Builder(
            ALIAS,
            KeyProperties.PURPOSE_SIGN or KeyProperties.PURPOSE_VERIFY,
        )
            .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
            .setDigests(KeyProperties.DIGEST_SHA256)
            .build()
        generator.initialize(spec)
        return generator.generateKeyPair()
    }

    private data class HttpResult(
        val status: Int,
        val json: JSONObject?,
        val errorCode: String?,
    )

    private fun postJson(path: String, body: JSONObject): HttpResult {
        val connection = URL(backendUrl + path).openConnection() as HttpURLConnection
        try {
            connection.requestMethod = "POST"
            connection.connectTimeout = 15_000
            connection.readTimeout = 15_000
            connection.doOutput = true
            connection.setRequestProperty("Content-Type", "application/json; charset=utf-8")
            connection.setRequestProperty("Accept", "application/json")
            connection.setRequestProperty("User-Agent", "QuickRecharge")
            val payload = body.toString().toByteArray(Charsets.UTF_8)
            connection.setFixedLengthStreamingMode(payload.size)
            connection.outputStream.use { it.write(payload) }
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val text = stream?.use { readLimited(it) } ?: ""
            var json: JSONObject? = null
            if (text.isNotEmpty()) {
                try {
                    json = JSONObject(text)
                } catch (_: Throwable) {
                    json = null
                }
            }
            val error = json?.optString("error", "")?.takeIf { it.isNotEmpty() }
            return HttpResult(status, json, error)
        } finally {
            connection.disconnect()
        }
    }

    private fun readLimited(input: InputStream): String {
        val out = ByteArrayOutputStream()
        val buffer = ByteArray(4096)
        var total = 0
        while (true) {
            val count = input.read(buffer)
            if (count < 0) {
                break
            }
            total += count
            if (total > MAX_RESPONSE_BYTES) {
                break
            }
            out.write(buffer, 0, count)
        }
        return out.toString("UTF-8")
    }

    companion object {
        const val PRODUCT_ID = "quickrecharge_lifetime"
        private const val ALIAS = "quickrecharge_license_key"
        private const val MAX_RESPONSE_BYTES = 256 * 1024

        /**
         * Returns null unless this build has both an HTTPS licence backend
         * URL (or a debug-only localhost endpoint) and the server signing key.
         * CI/release builds with no configuration therefore ship locked.
         */
        fun fromBuildConfig(): DirectApkLicenseProvider? {
            val url = BuildConfig.LICENSE_BACKEND_URL.trim().trimEnd('/')
            val publicKey = BuildConfig.LICENSE_PUBLIC_KEY.trim()
            if (url.isEmpty() || publicKey.isEmpty()) {
                return null
            }
            val uri = Uri.parse(url)
            val scheme = uri.scheme?.lowercase()
            val host = uri.host?.lowercase()
            if (host.isNullOrBlank()) {
                return null
            }
            val https = scheme == "https"
            val debugLocal = BuildConfig.DEBUG && scheme == "http" && (
                host == "localhost" ||
                    host == "127.0.0.1" ||
                    host == "10.0.2.2"
                )
            if (!https && !debugLocal) {
                return null
            }
            val label = BuildConfig.LICENSE_PRICE_LABEL.trim().takeIf { it.isNotEmpty() }
            return DirectApkLicenseProvider(url, publicKey, label)
        }
    }
}
