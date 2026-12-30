/**
 * Direct-APK licensing backend.
 *
 * Flow (no app accounts):
 *  1. The app creates an EC P-256 key pair in Android Keystore and sends the
 *     public key + SHA-256 fingerprint to POST /v1/checkout.
 *  2. The backend stores a pending order bound to that fingerprint and returns
 *     a hosted checkout URL. The web checkout hands off to the payment
 *     provider (Paystack adapter included; any provider can implement the
 *     same small interface).
 *  3. The provider webhook is verified server-side and the order becomes paid.
 *  4. The app proves possession of its device key by signing a short-lived
 *     server challenge (POST /v1/challenge then /v1/claim). The backend signs a
 *     device-bound entitlement token with its EC P-256 signing key.
 *  5. The app verifies that token offline against the embedded public key and
 *     the current install's key fingerprint. Reinstalling destroys the
 *     Android Keystore key, so a copied APK or a fresh download is locked and
 *     needs a new licence (the chosen one-time, no-account model).
 *
 * Two deliberately honest limits:
 *  - A rooted phone can patch its own client checks. The backend still only
 *    issues tokens to the device key that paid.
 *  - Revocation (refund/chargeback) is enforced server-side; the app picks it
 *    up on the next Restore purchase check. Offline tokens do not expire.
 */

import crypto from 'node:crypto';

export const PRODUCT_ID = 'quickrecharge_lifetime';
export const TOKEN_PREFIX = 'v1';
export const CHALLENGE_TTL_SEC = 300;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_BODY_BYTES = 48 * 1024;

export class LicenseError extends Error {
  constructor(status, code, message) {
    super(message || code);
    this.status = status;
    this.code = code;
  }
}

export function isUuid(value) {
  return typeof value === 'string' && UUID_RE.test(value);
}

export function publicKeyFingerprint(publicKeyDer) {
  return crypto.createHash('sha256').update(publicKeyDer).digest('hex');
}

/**
 * Validate a device public key: EC P-256 in X.509 SPKI DER, base64 encoded.
 * Returns {key, der, fingerprint, publicKey}.
 */
export function parseDevicePublicKey(publicKeyB64, expectedFingerprint = null) {
  if (typeof publicKeyB64 !== 'string' || publicKeyB64.length < 40 || publicKeyB64.length > 512) {
    throw new LicenseError(400, 'invalid_public_key', 'Device public key is missing or malformed.');
  }
  let der;
  try {
    der = Buffer.from(publicKeyB64, 'base64');
  } catch {
    throw new LicenseError(400, 'invalid_public_key', 'Device public key is not valid base64.');
  }
  if (der.length < 80 || der.length > 400) {
    throw new LicenseError(400, 'invalid_public_key', 'Device public key has an unexpected length.');
  }
  let key;
  try {
    key = crypto.createPublicKey({key: der, format: 'der', type: 'spki'});
  } catch {
    throw new LicenseError(400, 'invalid_public_key', 'Device public key could not be parsed.');
  }
  if (key.asymmetricKeyType !== 'ec') {
    throw new LicenseError(400, 'invalid_public_key', 'Device public key must be EC P-256.');
  }
  const curve = key.asymmetricKeyDetails?.namedCurve;
  if (curve && curve !== 'prime256v1' && curve !== 'P-256') {
    throw new LicenseError(400, 'invalid_public_key', 'Device public key must use curve P-256.');
  }
  const fingerprint = publicKeyFingerprint(der);
  if (expectedFingerprint != null && fingerprint !== String(expectedFingerprint).toLowerCase()) {
    throw new LicenseError(400, 'key_mismatch', 'Public key fingerprint does not match.');
  }
  return {key, der, fingerprint, publicKey: publicKeyB64};
}

export function signServerPayload(payload, privateKey) {
  const payloadB64 = Buffer.from(payload, 'utf8').toString('base64url');
  const signature = crypto.sign('sha256', Buffer.from(payloadB64, 'ascii'), privateKey);
  return `${payloadB64}.${signature.toString('base64url')}`;
}

export function verifyServerPayload(token, publicKey) {
  if (typeof token !== 'string' || token.length > 4096) {
    return null;
  }
  const dot = token.indexOf('.');
  if (dot <= 0 || dot !== token.lastIndexOf('.')) {
    return null;
  }
  const payloadB64 = token.slice(0, dot);
  const signatureB64 = token.slice(dot + 1);
  try {
    const payload = Buffer.from(payloadB64, 'base64url');
    const signature = Buffer.from(signatureB64, 'base64url');
    const ok = crypto.verify(
      'sha256',
      Buffer.from(payloadB64, 'ascii'),
      publicKey,
      signature,
    );
    return ok ? payload.toString('utf8') : null;
  } catch {
    return null;
  }
}

export function entitlementPayload({orderId, fingerprint, productId, issuedAt}) {
  return [TOKEN_PREFIX, orderId, fingerprint, productId, 'paid', String(issuedAt)].join('|');
}

export function issueEntitlementToken({orderId, fingerprint, productId, issuedAt}, privateKey) {
  return signServerPayload(
    entitlementPayload({orderId, fingerprint, productId, issuedAt}),
    privateKey,
  );
}

export function parseEntitlementPayload(payload) {
  const parts = String(payload || '').split('|');
  if (parts.length !== 6) {
    return null;
  }
  const [version, orderId, fingerprint, productId, status, issuedAtRaw] = parts;
  const issuedAt = Number(issuedAtRaw);
  if (
    version !== TOKEN_PREFIX ||
    !isUuid(orderId) ||
    !/^[0-9a-f]{64}$/.test(fingerprint) ||
    typeof productId !== 'string' ||
    productId.length === 0 ||
    status !== 'paid' ||
    !Number.isInteger(issuedAt) ||
    issuedAt <= 0
  ) {
    return null;
  }
  return {version, orderId, fingerprint, productId, status, issuedAt};
}

export function verifyDeviceSignature(deviceKey, message, signatureB64) {
  if (typeof signatureB64 !== 'string' || signatureB64.length < 40 || signatureB64.length > 256) {
    return false;
  }
  try {
    return crypto.verify(
      'sha256',
      Buffer.from(message, 'utf8'),
      deviceKey,
      Buffer.from(signatureB64, 'base64'),
    );
  } catch {
    return false;
  }
}

export function challengePayload({fingerprint, nonce, expiresAtSec}) {
  return ['challenge', TOKEN_PREFIX, fingerprint, nonce, String(expiresAtSec)].join('|');
}

export function parseSigningPrivateKey(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw new LicenseError(500, 'signing_key_missing', 'Signing key is not configured.');
  }
  const text = raw.trim();
  let key;
  try {
    key = text.includes('BEGIN')
      ? crypto.createPrivateKey({key: text.replace(/\\n/g, '\n'), format: 'pem'})
      : crypto.createPrivateKey({key: Buffer.from(text, 'base64'), format: 'der', type: 'pkcs8'});
  } catch {
    throw new LicenseError(500, 'signing_key_invalid', 'Signing key could not be parsed.');
  }
  if (key.asymmetricKeyType !== 'ec') {
    throw new LicenseError(500, 'signing_key_invalid', 'Signing key must be EC P-256.');
  }
  return key;
}

export function signingPublicKeyBase64(privateKey) {
  const publicKey = crypto.createPublicKey(privateKey);
  return publicKey.export({type: 'spki', format: 'der'}).toString('base64');
}

/* ------------------------------------------------------------------ store */

export class MemoryLicenseStore {
  constructor() {
    this.id = 'memory';
    this.orders = new Map();
  }

  copy(order) {
    return order ? {...order} : null;
  }

  async createOrder(order) {
    this.orders.set(order.orderId, {...order});
    return this.copy(order);
  }

  async getOrder(orderId) {
    return this.copy(this.orders.get(orderId));
  }

  async markPaid(orderId, providerReference, paidAt) {
    const order = this.orders.get(orderId);
    if (!order) {
      return null;
    }
    if (order.status === 'pending') {
      order.status = 'paid';
      order.providerReference = providerReference;
      order.paidAt = paidAt;
    }
    return this.copy(order);
  }

  async markRevoked(orderId, revokedAt) {
    const order = this.orders.get(orderId);
    if (!order) {
      return null;
    }
    if (order.status === 'paid' || order.status === 'pending') {
      order.status = 'revoked';
      order.revokedAt = revokedAt;
    }
    return this.copy(order);
  }

  async findLatestFinalByFingerprint(fingerprint) {
    const matches = [...this.orders.values()]
      .filter(order => order.keyFingerprint === fingerprint && order.status !== 'pending')
      .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return matches.length ? this.copy(matches[0]) : null;
  }

  async checkReady() {
    return true;
  }
}

function rowToOrder(row) {
  if (!row) {
    return null;
  }
  return {
    orderId: row.order_id,
    provider: row.provider,
    providerReference: row.provider_reference ?? null,
    productId: row.product_id,
    publicKey: row.public_key,
    keyFingerprint: row.key_fingerprint,
    status: row.status,
    amount: row.amount,
    currency: row.currency,
    createdAt: row.created_at,
    paidAt: row.paid_at ?? null,
    revokedAt: row.revoked_at ?? null,
  };
}

/**
 * Production store using Supabase PostgREST with the service_role key.
 * The service_role key stays in the backend environment. The table has RLS
 * enabled and no anon/authenticated grants (migration 004).
 */
export class SupabaseLicenseStore {
  constructor({url, serviceKey, table = 'license_orders', fetchFn = fetch}) {
    this.id = 'supabase';
    this.base = `${String(url).replace(/\/+$/, '')}/rest/v1/${table}`;
    this.serviceKey = serviceKey;
    this.fetchFn = fetchFn;
  }

  headers(extra = {}) {
    return {
      apikey: this.serviceKey,
      Authorization: `Bearer ${this.serviceKey}`,
      'Content-Type': 'application/json',
      ...extra,
    };
  }

  async request(method, query, body, prefer) {
    const extra = {};
    if (prefer) {
      extra.Prefer = prefer;
    }
    const res = await this.fetchFn(`${this.base}${query}`, {
      method,
      headers: this.headers(extra),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = null;
      }
    }
    if (!res.ok) {
      throw new LicenseError(502, 'store_error', 'Licence store request failed.');
    }
    return data;
  }

  async createOrder(order) {
    const row = {
      order_id: order.orderId,
      provider: order.provider,
      provider_reference: order.providerReference,
      product_id: order.productId,
      public_key: order.publicKey,
      key_fingerprint: order.keyFingerprint,
      status: order.status,
      amount: order.amount,
      currency: order.currency,
      created_at: order.createdAt,
      paid_at: order.paidAt,
      revoked_at: order.revokedAt,
    };
    await this.request('POST', '', row, 'return=minimal');
    return {...order};
  }

  async getOrder(orderId) {
    if (!isUuid(orderId)) {
      return null;
    }
    const rows = await this.request(
      'GET',
      `?order_id=eq.${encodeURIComponent(orderId)}&select=*`,
    );
    return Array.isArray(rows) && rows.length ? rowToOrder(rows[0]) : null;
  }

  async markPaid(orderId, providerReference, paidAt) {
    if (!isUuid(orderId)) {
      return null;
    }
    const rows = await this.request(
      'PATCH',
      `?order_id=eq.${encodeURIComponent(orderId)}&status=eq.pending`,
      {status: 'paid', provider_reference: providerReference, paid_at: paidAt},
      'return=representation',
    );
    if (Array.isArray(rows) && rows.length) {
      return rowToOrder(rows[0]);
    }
    return this.getOrder(orderId);
  }

  async markRevoked(orderId, revokedAt) {
    if (!isUuid(orderId)) {
      return null;
    }
    const rows = await this.request(
      'PATCH',
      `?order_id=eq.${encodeURIComponent(orderId)}&status=in.(pending,paid)`,
      {status: 'revoked', revoked_at: revokedAt},
      'return=representation',
    );
    if (Array.isArray(rows) && rows.length) {
      return rowToOrder(rows[0]);
    }
    return this.getOrder(orderId);
  }

  async findLatestFinalByFingerprint(fingerprint) {
    if (!/^[0-9a-f]{64}$/.test(String(fingerprint))) {
      return null;
    }
    const rows = await this.request(
      'GET',
      `?key_fingerprint=eq.${fingerprint}&status=in.(paid,revoked)` +
        '&order=created_at.desc&limit=1&select=*',
    );
    return Array.isArray(rows) && rows.length ? rowToOrder(rows[0]) : null;
  }

  /**
   * Health probe used by the deployed landing page. Returns true only if the
   * service-role key can query the license_orders table (migration 004).
   * Never exposes rows or the key.
   */
  async checkReady() {
    try {
      const res = await this.fetchFn(`${this.base}?select=order_id&limit=1`, {
        method: 'GET',
        headers: this.headers(),
      });
      return Boolean(res && res.ok);
    } catch {
      return false;
    }
  }
}

/* -------------------------------------------------------- payment providers */

export class UnavailablePaymentProvider {
  constructor() {
    this.id = 'not_connected';
  }

  isConfigured() {
    return false;
  }

  async initialize() {
    throw new LicenseError(503, 'provider_not_configured', 'Payments are not connected yet.');
  }

  verifyWebhook() {
    throw new LicenseError(503, 'provider_not_configured', 'Payments are not connected yet.');
  }
}

/**
 * Paystack hosted checkout adapter (works with test and live secret keys).
 * The app never sees the secret key or the buyer's email. Payment is verified
 * only by the signed webhook; the callback page alone never unlocks anything.
 */
export class PaystackProvider {
  constructor({secretKey, fetchFn = fetch, apiBase = 'https://api.paystack.co'}) {
    this.id = 'paystack';
    this.secretKey = secretKey || '';
    this.fetchFn = fetchFn;
    this.apiBase = apiBase.replace(/\/+$/, '');
  }

  isConfigured() {
    return this.secretKey.length > 0;
  }

  async initialize({orderId, email, amount, currency, callbackUrl, metadata}) {
    if (!this.isConfigured()) {
      throw new LicenseError(503, 'provider_not_configured', 'Payments are not connected yet.');
    }
    let res;
    try {
      res = await this.fetchFn(`${this.apiBase}/transaction/initialize`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email,
          amount,
          currency,
          reference: orderId,
          callback_url: callbackUrl,
          metadata,
        }),
      });
    } catch {
      throw new LicenseError(502, 'provider_unreachable', 'Payment provider is unreachable.');
    }
    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    const url = data?.data?.authorization_url;
    if (!res.ok || typeof url !== 'string' || !url.startsWith('https://')) {
      throw new LicenseError(502, 'provider_checkout_failed', 'Payment provider could not start checkout.');
    }
    return {authorizationUrl: url};
  }

  verifyWebhook(headers, rawBody) {
    if (!this.isConfigured()) {
      throw new LicenseError(503, 'provider_not_configured', 'Payments are not connected yet.');
    }
    const header =
      typeof headers?.get === 'function'
        ? headers.get('x-paystack-signature')
        : headers?.['x-paystack-signature'] || headers?.['X-Paystack-Signature'];
    if (typeof header !== 'string' || header.length === 0) {
      throw new LicenseError(401, 'invalid_webhook', 'Webhook signature is missing.');
    }
    const expected = crypto
      .createHmac('sha512', this.secretKey)
      .update(rawBody)
      .digest('hex');
    const a = Buffer.from(header.toLowerCase(), 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      throw new LicenseError(401, 'invalid_webhook', 'Webhook signature is invalid.');
    }
    let payload;
    try {
      payload = JSON.parse(rawBody.toString('utf8'));
    } catch {
      throw new LicenseError(400, 'invalid_webhook', 'Webhook body is not valid JSON.');
    }
    if (payload?.event === 'charge.success') {
      const data = payload.data || {};
      return {
        type: 'paid',
        orderId: data.reference,
        providerReference: data.reference,
        amount: data.amount,
        currency: data.currency,
      };
    }
    if (payload?.event === 'refund.processed' || payload?.event === 'charge.refunded') {
      const data = payload.data && typeof payload.data === 'object' ? payload.data : {};
      const nested = data.data && typeof data.data === 'object' ? data.data : {};
      const transaction =
        data.transaction && typeof data.transaction === 'object' ? data.transaction : {};
      const nestedTransaction =
        nested.transaction && typeof nested.transaction === 'object' ? nested.transaction : {};
      const reference =
        transaction.reference ||
        data.transaction_reference ||
        data.reference ||
        nestedTransaction.reference ||
        nested.transaction_reference ||
        nested.reference;
      return {
        type: 'revoked',
        orderId: reference,
        providerReference: reference,
      };
    }
    return {type: 'ignored', event: String(payload?.event || 'unknown')};
  }
}

/* ----------------------------------------------------------------- server */

const EMAIL_RE = /^[^@\s<>]{1,64}@[^@\s<>]+\.[^@\s<>]+$/;

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function readBody(req, limit = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', chunk => {
      total += chunk.length;
      if (total > limit) {
        reject(new LicenseError(413, 'body_too_large', 'Request body is too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', () => reject(new LicenseError(400, 'bad_request', 'Could not read request body.')));
  });
}

async function readJson(req) {
  const raw = await readBody(req);
  if (raw.length === 0) {
    return {};
  }
  try {
    const parsed = JSON.parse(raw.toString('utf8'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('not_object');
    }
    return parsed;
  } catch {
    throw new LicenseError(400, 'invalid_json', 'Request body must be a JSON object.');
  }
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function sendHtml(res, status, html) {
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy':
      "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
  });
  res.end(html);
}

function page(title, body) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
body{margin:0;background:#0b0f0d;color:#e9f5ea;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.5}
main{max-width:460px;margin:0 auto;padding:32px 20px}
.kicker{color:#b8ff5a;font-size:12px;letter-spacing:.14em;text-transform:uppercase}
h1{font-size:30px;line-height:1.1;margin:10px 0 14px}
p{color:#b8c7bb;font-size:15px}
.card{border:1px solid #243328;border-radius:16px;padding:18px;margin:18px 0;background:#111813}
.price{font-size:26px;font-weight:800;color:#fff;margin:8px 0}
label{display:block;font-size:13px;color:#b8c7bb;margin:14px 0 6px}
input{width:100%;box-sizing:border-box;padding:13px 12px;border-radius:10px;border:1px solid #2e4234;background:#0b0f0d;color:#fff;font-size:16px}
button{width:100%;margin-top:16px;padding:14px;border:0;border-radius:999px;background:#b8ff5a;color:#0b0f0d;font-weight:800;font-size:16px}
small{display:block;color:#8fa092;font-size:12px;margin-top:12px}
</style>
</head>
<body><main>${body}</main></body>
</html>`;
}

function authAdmin(headers, adminToken) {
  const header = headers?.authorization || headers?.Authorization || '';
  if (!adminToken || typeof header !== 'string' || !header.startsWith('Bearer ')) {
    return false;
  }
  const supplied = header.slice(7);
  const a = Buffer.from(supplied, 'utf8');
  const b = Buffer.from(adminToken, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function createLicenseHandler({
  store,
  paymentProvider = new UnavailablePaymentProvider(),
  signingPrivateKey,
  publicBaseUrl = 'https://pay.example.invalid',
  productId = PRODUCT_ID,
  amount = 100,
  currency = 'NGN',
  priceLabel = null,
  adminToken = '',
  now = () => Date.now(),
  randomBytes = crypto.randomBytes,
}) {
  if (!store) {
    throw new Error('store is required');
  }
  if (!signingPrivateKey || signingPrivateKey.asymmetricKeyType !== 'ec') {
    throw new Error('EC signingPrivateKey is required');
  }
  const signingPublicKey = crypto.createPublicKey(signingPrivateKey);
  const base = String(publicBaseUrl).replace(/\/+$/, '');
  const currencyCode = String(currency).toUpperCase();
  const label = priceLabel || `${currencyCode} ${(amount / 100).toFixed(2)}`;

  async function handleCheckout(req, res) {
    const body = await readJson(req);
    if (body.productId !== productId) {
      throw new LicenseError(400, 'unknown_product', 'Unknown product.');
    }
    const device = parseDevicePublicKey(body.publicKey, body.keyFingerprint);
    if (!paymentProvider.isConfigured()) {
      throw new LicenseError(503, 'provider_not_configured', 'Payments are not connected yet.');
    }
    const orderId = crypto.randomUUID();
    const createdAt = new Date(now()).toISOString();
    const order = {
      orderId,
      provider: paymentProvider.id,
      providerReference: null,
      productId,
      publicKey: device.publicKey,
      keyFingerprint: device.fingerprint,
      status: 'pending',
      amount,
      currency: currencyCode,
      createdAt,
      paidAt: null,
      revokedAt: null,
    };
    await store.createOrder(order);
    sendJson(res, 200, {
      ok: true,
      orderId,
      status: 'pending',
      priceLabel: label,
      checkoutUrl: `${base}/checkout/${orderId}`,
    });
  }

  async function handleCheckoutPage(req, res, orderId) {
    if (!isUuid(orderId)) {
      throw new LicenseError(404, 'order_not_found', 'Order not found.');
    }
    const order = await store.getOrder(orderId);
    if (!order) {
      throw new LicenseError(404, 'order_not_found', 'Order not found.');
    }
    if (order.status !== 'pending') {
      sendHtml(
        res,
        200,
        page(
          'QuickRecharge checkout',
          `<div class="kicker">QuickRecharge</div>
           <h1>This order is already ${escapeHtml(order.status)}.</h1>
           <p>Return to QuickRecharge and tap Restore purchase. If you did not pay, no licence will be issued.</p>`,
        ),
      );
      return;
    }
    sendHtml(
      res,
      200,
      page(
        'QuickRecharge checkout',
        `<div class="kicker">QuickRecharge / One-time licence</div>
         <h1>Unlock Power Mode</h1>
         <p>No subscription and no app account. The licence is bound to this install's secure device key.</p>
         <div class="card">
           <div>Power Mode — lifetime licence</div>
           <div class="price">${escapeHtml(label)}</div>
           <form method="post" action="/v1/checkout/${escapeHtml(orderId)}/start">
             <label for="email">Email for your payment receipt</label>
             <input id="email" name="email" type="email" required maxlength="200" autocomplete="email" placeholder="you@example.com">
             <button type="submit">Continue to secure payment</button>
           </form>
           <small>Payment is verified by the provider's signed webhook. The email is sent only to the payment provider for the receipt; QuickRecharge does not create an account. Reinstalling removes the device key and needs a new licence.</small>
         </div>
         <p>After paying, return to QuickRecharge and tap <strong>Restore purchase</strong>.</p>`,
      ),
    );
  }

  async function handleCheckoutStart(req, res, orderId) {
    if (!isUuid(orderId)) {
      throw new LicenseError(404, 'order_not_found', 'Order not found.');
    }
    const order = await store.getOrder(orderId);
    if (!order) {
      throw new LicenseError(404, 'order_not_found', 'Order not found.');
    }
    if (order.status !== 'pending') {
      throw new LicenseError(409, 'order_not_pending', 'This order can no longer be paid.');
    }
    if (!paymentProvider.isConfigured()) {
      throw new LicenseError(503, 'provider_not_configured', 'Payments are not connected yet.');
    }
    const raw = await readBody(req);
    const form = new URLSearchParams(raw.toString('utf8'));
    const email = String(form.get('email') || '').trim();
    if (!EMAIL_RE.test(email) || email.length > 200) {
      sendHtml(
        res,
        400,
        page(
          'QuickRecharge checkout',
          `<div class="kicker">QuickRecharge</div><h1>Check the email address.</h1>
           <p>Go back and enter a valid email for your payment receipt.</p>`,
        ),
      );
      return;
    }
    const started = await paymentProvider.initialize({
      orderId: order.orderId,
      email,
      amount: order.amount,
      currency: order.currency,
      callbackUrl: `${base}/checkout/done`,
      metadata: {order_id: order.orderId, product_id: order.productId},
    });
    if (typeof started?.authorizationUrl !== 'string' || !started.authorizationUrl.startsWith('https://')) {
      throw new LicenseError(502, 'provider_checkout_failed', 'Payment provider did not return a checkout URL.');
    }
    res.writeHead(303, {
      Location: started.authorizationUrl,
      'Cache-Control': 'no-store',
    });
    res.end();
  }

  function handleCheckoutDone(req, res) {
    sendHtml(
      res,
      200,
      page(
        'QuickRecharge payment submitted',
        `<div class="kicker">QuickRecharge</div>
         <h1>Payment submitted.</h1>
         <p>Return to QuickRecharge and tap <strong>Restore purchase</strong> to collect your licence on this device.</p>
         <p>If the provider is still confirming the payment, wait a few seconds and tap it again. Nothing is unlocked until the signed payment confirmation reaches the licence server.</p>`,
      ),
    );
  }

  async function handleWebhook(req, res, providerId) {
    if (providerId !== paymentProvider.id) {
      throw new LicenseError(404, 'unknown_provider', 'Unknown payment provider.');
    }
    const raw = await readBody(req);
    let event;
    try {
      event = paymentProvider.verifyWebhook(req.headers, raw);
    } catch (err) {
      if (err instanceof LicenseError) {
        throw err;
      }
      throw new LicenseError(401, 'invalid_webhook', 'Webhook rejected.');
    }
    if (!event || event.type === 'ignored') {
      sendJson(res, 200, {ok: true, ignored: true});
      return;
    }
    if (!isUuid(event.orderId)) {
      throw new LicenseError(400, 'invalid_order_id', 'Webhook order reference is invalid.');
    }
    const order = await store.getOrder(event.orderId);
    if (!order) {
      throw new LicenseError(404, 'order_not_found', 'Webhook order not found.');
    }
    if (order.provider !== paymentProvider.id) {
      throw new LicenseError(400, 'provider_mismatch', 'Webhook provider does not match the order.');
    }
    const timestamp = new Date(now()).toISOString();
    if (event.type === 'paid') {
      if (event.amount !== order.amount || String(event.currency || '').toUpperCase() !== order.currency) {
        throw new LicenseError(400, 'payment_mismatch', 'Payment amount or currency does not match the order.');
      }
      const updated = await store.markPaid(order.orderId, event.providerReference || order.orderId, timestamp);
      sendJson(res, 200, {ok: true, status: updated?.status || 'paid'});
      return;
    }
    if (event.type === 'revoked') {
      const updated = await store.markRevoked(order.orderId, timestamp);
      sendJson(res, 200, {ok: true, status: updated?.status || 'revoked'});
      return;
    }
    sendJson(res, 200, {ok: true, ignored: true});
  }

  async function handleChallenge(req, res) {
    const body = await readJson(req);
    const device = parseDevicePublicKey(body.publicKey, body.keyFingerprint);
    const expiresAtSec = Math.floor(now() / 1000) + CHALLENGE_TTL_SEC;
    const nonce = randomBytes(32).toString('base64url');
    const challenge = signServerPayload(
      challengePayload({fingerprint: device.fingerprint, nonce, expiresAtSec}),
      signingPrivateKey,
    );
    sendJson(res, 200, {
      ok: true,
      challenge,
      expiresAt: expiresAtSec * 1000,
    });
  }

  async function handleClaim(req, res) {
    const body = await readJson(req);
    const device = parseDevicePublicKey(body.publicKey);
    if (typeof body.challenge !== 'string' || typeof body.signature !== 'string') {
      throw new LicenseError(400, 'bad_request', 'Challenge and signature are required.');
    }
    const payload = verifyServerPayload(body.challenge, signingPublicKey);
    if (!payload) {
      throw new LicenseError(401, 'challenge_invalid', 'Challenge is not valid.');
    }
    const parts = payload.split('|');
    if (
      parts.length !== 5 ||
      parts[0] !== 'challenge' ||
      parts[1] !== TOKEN_PREFIX ||
      parts[2] !== device.fingerprint ||
      parts[3].length < 20
    ) {
      throw new LicenseError(401, 'challenge_invalid', 'Challenge does not match this device key.');
    }
    const expiresAtSec = Number(parts[4]);
    if (!Number.isInteger(expiresAtSec) || expiresAtSec <= Math.floor(now() / 1000)) {
      throw new LicenseError(401, 'challenge_expired', 'Challenge has expired. Try Restore purchase again.');
    }
    if (!verifyDeviceSignature(device.key, body.challenge, body.signature)) {
      throw new LicenseError(401, 'device_signature_invalid', 'Device signature is invalid.');
    }
    const order = await store.findLatestFinalByFingerprint(device.fingerprint);
    if (!order) {
      throw new LicenseError(402, 'not_purchased', 'No paid licence was found for this install.');
    }
    if (order.status !== 'paid' || order.productId !== productId) {
      throw new LicenseError(403, 'revoked', 'This licence was refunded or revoked.');
    }
    const issuedAt = Math.floor(now() / 1000);
    const token = issueEntitlementToken(
      {
        orderId: order.orderId,
        fingerprint: device.fingerprint,
        productId: order.productId,
        issuedAt,
      },
      signingPrivateKey,
    );
    sendJson(res, 200, {
      ok: true,
      unlocked: true,
      token,
      status: 'paid',
      message: 'Licence verified and active on this device.',
    });
  }

  async function handleAdminRevoke(req, res) {
    if (!adminToken || !authAdmin(req.headers, adminToken)) {
      throw new LicenseError(401, 'unauthorized', 'Admin token is required.');
    }
    const body = await readJson(req);
    if (!isUuid(body.orderId)) {
      throw new LicenseError(400, 'invalid_order_id', 'A valid orderId is required.');
    }
    const order = await store.getOrder(body.orderId);
    if (!order) {
      throw new LicenseError(404, 'order_not_found', 'Order not found.');
    }
    const updated = await store.markRevoked(order.orderId, new Date(now()).toISOString());
    sendJson(res, 200, {ok: true, status: updated?.status || 'revoked'});
  }

  return async function licenseHandler(req, res) {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      const pathname = url.pathname;
      const method = (req.method || 'GET').toUpperCase();

      if (method === 'GET' && pathname === '/health') {
        let storeReady = null;
        if (typeof store.checkReady === 'function') {
          try {
            storeReady = Boolean(await store.checkReady());
          } catch {
            storeReady = false;
          }
        }
        sendJson(res, 200, {
          ok: true,
          service: 'quickrecharge-license',
          provider: paymentProvider.id,
          providerConfigured: paymentProvider.isConfigured(),
          store: store.id || 'custom',
          storeReady,
          productId,
          priceLabel: label,
        });
        return;
      }
      if (method === 'POST' && pathname === '/v1/checkout') {
        await handleCheckout(req, res);
        return;
      }
      const checkoutMatch = pathname.match(/^\/checkout\/([0-9a-f-]{36})$/i);
      if (method === 'GET' && checkoutMatch) {
        await handleCheckoutPage(req, res, checkoutMatch[1]);
        return;
      }
      const startMatch = pathname.match(/^\/v1\/checkout\/([0-9a-f-]{36})\/start$/i);
      if (method === 'POST' && startMatch) {
        await handleCheckoutStart(req, res, startMatch[1]);
        return;
      }
      if (method === 'GET' && pathname === '/checkout/done') {
        handleCheckoutDone(req, res);
        return;
      }
      const webhookMatch = pathname.match(/^\/v1\/webhook\/([a-z0-9_]+)$/i);
      if (method === 'POST' && webhookMatch) {
        await handleWebhook(req, res, webhookMatch[1].toLowerCase());
        return;
      }
      if (method === 'POST' && pathname === '/v1/challenge') {
        await handleChallenge(req, res);
        return;
      }
      if (method === 'POST' && pathname === '/v1/claim') {
        await handleClaim(req, res);
        return;
      }
      if (method === 'POST' && pathname === '/v1/admin/revoke') {
        await handleAdminRevoke(req, res);
        return;
      }
      sendJson(res, 404, {ok: false, error: 'not_found', message: 'Not found.'});
    } catch (err) {
      if (err instanceof LicenseError) {
        sendJson(res, err.status, {ok: false, error: err.code, message: err.message});
        return;
      }
      sendJson(res, 500, {ok: false, error: 'server_error', message: 'The licence server hit an error.'});
    }
  };
}

export function loadLicenseConfigFromEnv(env = process.env) {
  const publicBaseUrl = String(env.PUBLIC_BASE_URL || '').replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(publicBaseUrl)) {
    throw new LicenseError(500, 'config_error', 'PUBLIC_BASE_URL must be an absolute URL.');
  }
  const amount = Number.parseInt(String(env.PRICE_AMOUNT || ''), 10);
  if (!Number.isInteger(amount) || amount <= 0) {
    throw new LicenseError(500, 'config_error', 'PRICE_AMOUNT must be a positive integer in minor units.');
  }
  const currency = String(env.PRICE_CURRENCY || 'NGN').toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new LicenseError(500, 'config_error', 'PRICE_CURRENCY must be a three-letter code.');
  }
  const supabaseUrl = String(env.SUPABASE_URL || '').replace(/\/+$/, '');
  const supabaseServiceKey = String(env.SUPABASE_SERVICE_ROLE_KEY || '');
  if (!/^https:\/\//i.test(supabaseUrl) || !supabaseServiceKey) {
    throw new LicenseError(500, 'config_error', 'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.');
  }
  const signingPrivateKey = parseSigningPrivateKey(env.LICENSE_SIGNING_PRIVATE_KEY);
  const port = Number.parseInt(String(env.PORT || '8787'), 10);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new LicenseError(500, 'config_error', 'PORT is invalid.');
  }
  const providerName = String(env.PAYMENT_PROVIDER || 'none').toLowerCase();
  let paymentProvider = new UnavailablePaymentProvider();
  if (providerName === 'paystack' && env.PAYSTACK_SECRET_KEY) {
    paymentProvider = new PaystackProvider({secretKey: env.PAYSTACK_SECRET_KEY});
  }
  return {
    port,
    publicBaseUrl,
    productId: String(env.PRODUCT_ID || PRODUCT_ID),
    amount,
    currency,
    priceLabel: env.PRICE_LABEL ? String(env.PRICE_LABEL) : null,
    adminToken: String(env.ADMIN_TOKEN || ''),
    supabaseUrl,
    supabaseServiceKey,
    signingPrivateKey,
    paymentProvider,
  };
}
