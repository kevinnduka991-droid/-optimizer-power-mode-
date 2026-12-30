import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {createServer} from 'node:http';

import {
  CHALLENGE_TTL_SEC,
  LicenseError,
  MemoryLicenseStore,
  PaystackProvider,
  PRODUCT_ID,
  SupabaseLicenseStore,
  UnavailablePaymentProvider,
  createLicenseHandler,
  issueEntitlementToken,
  loadLicenseConfigFromEnv,
  parseEntitlementPayload,
  parseSigningPrivateKey,
  publicKeyFingerprint,
  signServerPayload,
  verifyServerPayload,
} from '../licensing.mjs';

const AMOUNT = 50000;
const CURRENCY = 'NGN';
const BASE = 'https://pay.example.test';

class FakeProvider {
  constructor() {
    this.id = 'paystack';
    this.initialized = [];
  }

  isConfigured() {
    return true;
  }

  async initialize(request) {
    this.initialized.push(request);
    return {authorizationUrl: `https://pay.example.test/pay/${request.orderId}`};
  }

  verifyWebhook(headers, rawBody) {
    assert.equal(headers['x-test-signature'], 'valid', 'test webhook signature');
    const payload = JSON.parse(rawBody.toString('utf8'));
    if (payload.event === 'charge.success') {
      const d = payload.data || {};
      return {
        type: 'paid',
        orderId: d.reference,
        providerReference: d.reference,
        amount: d.amount,
        currency: d.currency,
      };
    }
    if (payload.event === 'refund.processed') {
      return {
        type: 'revoked',
        orderId: payload.data?.transaction?.reference,
        providerReference: payload.data?.transaction?.reference,
      };
    }
    return {type: 'ignored'};
  }
}

function makeDevice() {
  const {publicKey, privateKey} = crypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const der = publicKey.export({type: 'spki', format: 'der'});
  return {
    publicKeyB64: der.toString('base64'),
    fingerprint: publicKeyFingerprint(der),
    privateKey,
  };
}

function signChallenge(device, challenge) {
  return crypto
    .sign('sha256', Buffer.from(challenge, 'utf8'), device.privateKey)
    .toString('base64');
}

async function setup(options = {}) {
  const signatureKeys = crypto.generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
  const store = options.store || new MemoryLicenseStore();
  const paymentProvider = options.paymentProvider || new FakeProvider();
  let clock = 1_800_000_000_000;
  const handler = createLicenseHandler({
    store,
    paymentProvider,
    signingPrivateKey: signatureKeys.privateKey,
    publicBaseUrl: BASE,
    productId: PRODUCT_ID,
    amount: AMOUNT,
    currency: CURRENCY,
    priceLabel: 'NGN 500',
    adminToken: 'admin-secret',
    now: () => clock,
  });
  const server = createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const url = `http://127.0.0.1:${port}`;
  const advance = ms => {
    clock += ms;
  };
  return {
    url,
    store,
    paymentProvider,
    publicKey: signatureKeys.publicKey,
    advance,
    close: () => new Promise(resolve => server.close(resolve)),
  };
}

async function requestJson(base, method, path, body, headers = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? {'content-type': 'application/json'} : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return {status: res.status, json, text, headers: res.headers};
}

async function createOrder(base, device) {
  const res = await requestJson(base, 'POST', '/v1/checkout', {
    productId: PRODUCT_ID,
    publicKey: device.publicKeyB64,
    keyFingerprint: device.fingerprint,
  });
  assert.equal(res.status, 200, res.text);
  return res.json;
}

async function sendPaidWebhook(base, orderId, overrides = {}) {
  const body = JSON.stringify({
    event: 'charge.success',
    data: {
      reference: orderId,
      amount: overrides.amount ?? AMOUNT,
      currency: overrides.currency ?? CURRENCY,
      status: 'success',
    },
  });
  const headers = {'x-test-signature': overrides.signature ?? 'valid', 'content-type': 'application/json'};
  const res = await fetch(`${base}/v1/webhook/paystack`, {method: 'POST', headers, body});
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return {status: res.status, json, text};
}

async function claimFor(base, device, overrideSignature = null) {
  const challengeRes = await requestJson(base, 'POST', '/v1/challenge', {
    publicKey: device.publicKeyB64,
    keyFingerprint: device.fingerprint,
  });
  assert.equal(challengeRes.status, 200, challengeRes.text);
  const challenge = challengeRes.json.challenge;
  const signature = overrideSignature ?? signChallenge(device, challenge);
  return requestJson(base, 'POST', '/v1/claim', {
    publicKey: device.publicKeyB64,
    challenge,
    signature,
  });
}

test('checkout creates a pending order bound to the device key', async t => {
  const ctx = await setup();
  t.after(ctx.close);
  const device = makeDevice();
  const order = await createOrder(ctx.url, device);
  assert.equal(order.ok, true);
  assert.equal(order.status, 'pending');
  assert.equal(order.checkoutUrl, `${BASE}/checkout/${order.orderId}`);
  const stored = await ctx.store.getOrder(order.orderId);
  assert.equal(stored.status, 'pending');
  assert.equal(stored.keyFingerprint, device.fingerprint);
});

test('checkout rejects bad keys, mismatched fingerprints and unknown products', async t => {
  const ctx = await setup();
  t.after(ctx.close);
  const device = makeDevice();
  const mismatch = await requestJson(ctx.url, 'POST', '/v1/checkout', {
    productId: PRODUCT_ID,
    publicKey: device.publicKeyB64,
    keyFingerprint: '0'.repeat(64),
  });
  assert.equal(mismatch.status, 400);
  assert.equal(mismatch.json.error, 'key_mismatch');

  const wrongProduct = await requestJson(ctx.url, 'POST', '/v1/checkout', {
    productId: 'something_else',
    publicKey: device.publicKeyB64,
    keyFingerprint: device.fingerprint,
  });
  assert.equal(wrongProduct.status, 400);
  assert.equal(wrongProduct.json.error, 'unknown_product');

  const malformed = await requestJson(ctx.url, 'POST', '/v1/checkout', {
    productId: PRODUCT_ID,
    publicKey: 'not-a-key',
    keyFingerprint: device.fingerprint,
  });
  assert.equal(malformed.status, 400);
  assert.equal(malformed.json.error, 'invalid_public_key');
});

test('unpaid install cannot claim a licence', async t => {
  const ctx = await setup();
  t.after(ctx.close);
  const device = makeDevice();
  await createOrder(ctx.url, device);
  const claim = await claimFor(ctx.url, device);
  assert.equal(claim.status, 402);
  assert.equal(claim.json.error, 'not_purchased');
});

test('valid signed webhook marks paid, is idempotent, and claim issues a signed device-bound token', async t => {
  const ctx = await setup();
  t.after(ctx.close);
  const device = makeDevice();
  const order = await createOrder(ctx.url, device);
  const paid = await sendPaidWebhook(ctx.url, order.orderId);
  assert.equal(paid.status, 200);
  assert.equal(paid.json.status, 'paid');
  const duplicate = await sendPaidWebhook(ctx.url, order.orderId);
  assert.equal(duplicate.status, 200);
  assert.equal(duplicate.json.status, 'paid');

  const claim = await claimFor(ctx.url, device);
  assert.equal(claim.status, 200, claim.text);
  assert.equal(claim.json.unlocked, true);
  const payload = verifyServerPayload(claim.json.token, ctx.publicKey);
  assert.ok(payload, 'token signature must verify with server public key');
  const parsed = parseEntitlementPayload(payload);
  assert.equal(parsed.orderId, order.orderId);
  assert.equal(parsed.fingerprint, device.fingerprint);
  assert.equal(parsed.productId, PRODUCT_ID);
  assert.equal(parsed.status, 'paid');
});

test('webhook rejects invalid signature, wrong amount or currency, and unknown orders', async t => {
  const ctx = await setup();
  t.after(ctx.close);
  const device = makeDevice();
  const order = await createOrder(ctx.url, device);

  const badSig = await sendPaidWebhook(ctx.url, order.orderId, {signature: 'wrong'});
  assert.equal(badSig.status, 401);
  assert.equal((await ctx.store.getOrder(order.orderId)).status, 'pending');

  const wrongAmount = await sendPaidWebhook(ctx.url, order.orderId, {amount: 100});
  assert.equal(wrongAmount.status, 400);
  assert.equal(wrongAmount.json.error, 'payment_mismatch');
  assert.equal((await ctx.store.getOrder(order.orderId)).status, 'pending');

  const wrongCurrency = await sendPaidWebhook(ctx.url, order.orderId, {currency: 'USD'});
  assert.equal(wrongCurrency.status, 400);
  assert.equal(wrongCurrency.json.error, 'payment_mismatch');

  const unknown = await sendPaidWebhook(ctx.url, crypto.randomUUID());
  assert.equal(unknown.status, 404);
});

test('payment claim requires a fresh challenge and the matching device signature', async t => {
  const ctx = await setup();
  t.after(ctx.close);
  const device = makeDevice();
  const order = await createOrder(ctx.url, device);
  await sendPaidWebhook(ctx.url, order.orderId);

  const badSignature = await claimFor(ctx.url, device, Buffer.alloc(70, 1).toString('base64'));
  assert.equal(badSignature.status, 401);
  assert.equal(badSignature.json.error, 'device_signature_invalid');

  const other = makeDevice();
  const wrongDevice = await claimFor(ctx.url, other);
  assert.equal(wrongDevice.status, 402);
  assert.equal(wrongDevice.json.error, 'not_purchased');

  const challengeRes = await requestJson(ctx.url, 'POST', '/v1/challenge', {
    publicKey: device.publicKeyB64,
    keyFingerprint: device.fingerprint,
  });
  const challenge = challengeRes.json.challenge;
  const signature = signChallenge(device, challenge);
  ctx.advance((CHALLENGE_TTL_SEC + 1) * 1000);
  const expired = await requestJson(ctx.url, 'POST', '/v1/claim', {
    publicKey: device.publicKeyB64,
    challenge,
    signature,
  });
  assert.equal(expired.status, 401);
  assert.equal(expired.json.error, 'challenge_expired');

  const forged = signServerPayload(
    `challenge|v1|${device.fingerprint}|${'n'.repeat(32)}|${Math.floor(Date.now() / 1000) + 10}`,
    crypto.generateKeyPairSync('ec', {namedCurve: 'prime256v1'}).privateKey,
  );
  const forgedClaim = await requestJson(ctx.url, 'POST', '/v1/claim', {
    publicKey: device.publicKeyB64,
    challenge: forged,
    signature: signChallenge(device, forged),
  });
  assert.equal(forgedClaim.status, 401);
  assert.equal(forgedClaim.json.error, 'challenge_invalid');
});

test('refund/revocation blocks further claims and admin endpoint requires a token', async t => {
  const ctx = await setup();
  t.after(ctx.close);
  const device = makeDevice();
  const order = await createOrder(ctx.url, device);
  await sendPaidWebhook(ctx.url, order.orderId);
  assert.equal((await claimFor(ctx.url, device)).status, 200);

  const noAuth = await requestJson(ctx.url, 'POST', '/v1/admin/revoke', {orderId: order.orderId});
  assert.equal(noAuth.status, 401);

  const revoke = await requestJson(
    ctx.url,
    'POST',
    '/v1/admin/revoke',
    {orderId: order.orderId},
    {authorization: 'Bearer admin-secret'},
  );
  assert.equal(revoke.status, 200);
  assert.equal(revoke.json.status, 'revoked');

  const revoked = await claimFor(ctx.url, device);
  assert.equal(revoked.status, 403);
  assert.equal(revoked.json.error, 'revoked');

  const refundBody = JSON.stringify({
    event: 'refund.processed',
    data: {transaction: {reference: order.orderId}},
  });
  const refund = await fetch(`${ctx.url}/v1/webhook/paystack`, {
    method: 'POST',
    headers: {'x-test-signature': 'valid', 'content-type': 'application/json'},
    body: refundBody,
  });
  assert.equal(refund.status, 200);
});

test('provider not configured refuses checkout and reports honest health', async t => {
  const ctx = await setup({paymentProvider: new UnavailablePaymentProvider()});
  t.after(ctx.close);
  const health = await requestJson(ctx.url, 'GET', '/health');
  assert.equal(health.status, 200);
  assert.equal(health.json.providerConfigured, false);
  const device = makeDevice();
  const checkout = await requestJson(ctx.url, 'POST', '/v1/checkout', {
    productId: PRODUCT_ID,
    publicKey: device.publicKeyB64,
    keyFingerprint: device.fingerprint,
  });
  assert.equal(checkout.status, 503);
  assert.equal(checkout.json.error, 'provider_not_configured');
});

test('checkout page renders price and form, and start validates email and redirects to provider', async t => {
  const ctx = await setup();
  t.after(ctx.close);
  const device = makeDevice();
  const order = await createOrder(ctx.url, device);
  const pageRes = await fetch(`${ctx.url}/checkout/${order.orderId}`);
  assert.equal(pageRes.status, 200);
  assert.match(pageRes.headers.get('content-security-policy'), /default-src 'none'/);
  const html = await pageRes.text();
  assert.match(html, /NGN 500/);
  assert.match(html, new RegExp(`/v1/checkout/${order.orderId}/start`));
  assert.match(html, /Restore purchase/);

  const badEmail = await fetch(`${ctx.url}/v1/checkout/${order.orderId}/start`, {
    method: 'POST',
    headers: {'content-type': 'application/x-www-form-urlencoded'},
    body: 'email=not-an-email',
  });
  assert.equal(badEmail.status, 400);

  const start = await fetch(`${ctx.url}/v1/checkout/${order.orderId}/start`, {
    method: 'POST',
    headers: {'content-type': 'application/x-www-form-urlencoded'},
    body: 'email=buyer%40example.com',
    redirect: 'manual',
  });
  assert.equal(start.status, 303);
  assert.equal(start.headers.get('location'), `https://pay.example.test/pay/${order.orderId}`);
  assert.equal(ctx.paymentProvider.initialized[0].email, 'buyer@example.com');
  assert.equal(ctx.paymentProvider.initialized[0].amount, AMOUNT);

  const done = await fetch(`${ctx.url}/checkout/done`);
  assert.equal(done.status, 200);
  assert.match(await done.text(), /Restore purchase/);
});

test('Paystack adapter signs webhooks with HMAC-SHA512 and checks provider response', async () => {
  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push({url, init});
    return new Response(
      JSON.stringify({status: true, data: {authorization_url: 'https://checkout.paystack.com/xyz'}}),
      {status: 200, headers: {'content-type': 'application/json'}},
    );
  };
  const provider = new PaystackProvider({secretKey: 'sk_test_example', fetchFn: fakeFetch});
  const started = await provider.initialize({
    orderId: '11111111-2222-4333-8444-555555555555',
    email: 'buyer@example.com',
    amount: AMOUNT,
    currency: CURRENCY,
    callbackUrl: `${BASE}/checkout/done`,
    metadata: {order_id: '11111111-2222-4333-8444-555555555555'},
  });
  assert.equal(started.authorizationUrl, 'https://checkout.paystack.com/xyz');
  assert.equal(calls[0].url, 'https://api.paystack.co/transaction/initialize');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer sk_test_example');
  const sent = JSON.parse(calls[0].init.body);
  assert.equal(sent.reference, '11111111-2222-4333-8444-555555555555');
  assert.equal(sent.amount, AMOUNT);

  const raw = Buffer.from(
    JSON.stringify({
      event: 'charge.success',
      data: {
        reference: '11111111-2222-4333-8444-555555555555',
        amount: AMOUNT,
        currency: CURRENCY,
      },
    }),
  );
  const signature = crypto.createHmac('sha512', 'sk_test_example').update(raw).digest('hex');
  const event = provider.verifyWebhook({'x-paystack-signature': signature}, raw);
  assert.equal(event.type, 'paid');
  assert.equal(event.orderId, '11111111-2222-4333-8444-555555555555');
  assert.equal(event.amount, AMOUNT);

  const refundRaw = Buffer.from(
    JSON.stringify({
      event: 'refund.processed',
      data: {transaction: {reference: '11111111-2222-4333-8444-555555555555'}},
    }),
  );
  const refundSig = crypto.createHmac('sha512', 'sk_test_example').update(refundRaw).digest('hex');
  const refund = provider.verifyWebhook({'x-paystack-signature': refundSig}, refundRaw);
  assert.equal(refund.type, 'revoked');
  assert.equal(refund.orderId, '11111111-2222-4333-8444-555555555555');

  for (const refundData of [
    {transaction_reference: '11111111-2222-4333-8444-555555555555'},
    {reference: '11111111-2222-4333-8444-555555555555'},
    {data: {transaction_reference: '11111111-2222-4333-8444-555555555555'}},
  ]) {
    const altRaw = Buffer.from(JSON.stringify({event: 'refund.processed', data: refundData}));
    const altSig = crypto.createHmac('sha512', 'sk_test_example').update(altRaw).digest('hex');
    const alt = provider.verifyWebhook({'x-paystack-signature': altSig}, altRaw);
    assert.equal(alt.type, 'revoked');
    assert.equal(alt.orderId, '11111111-2222-4333-8444-555555555555');
  }

  assert.throws(
    () => provider.verifyWebhook({'x-paystack-signature': 'deadbeef'}, raw),
    err => err instanceof LicenseError && err.status === 401,
  );
});

test('Supabase store uses service role REST with locked table row names', async () => {
  const calls = [];
  const fetchFn = async (url, init) => {
    calls.push({url, init});
    if (init.method === 'POST') {
      return new Response('', {status: 201});
    }
    if (init.method === 'PATCH') {
      return new Response(
        JSON.stringify([
          {
            order_id: '11111111-2222-4333-8444-555555555555',
            provider: 'paystack',
            provider_reference: '11111111-2222-4333-8444-555555555555',
            product_id: PRODUCT_ID,
            public_key: 'abc',
            key_fingerprint: 'a'.repeat(64),
            status: 'paid',
            amount: AMOUNT,
            currency: CURRENCY,
            created_at: '2026-12-22T00:00:00.000Z',
            paid_at: '2026-12-22T00:01:00.000Z',
            revoked_at: null,
          },
        ]),
        {status: 200},
      );
    }
    return new Response(JSON.stringify([]), {status: 200});
  };
  const store = new SupabaseLicenseStore({
    url: 'https://project.supabase.co',
    serviceKey: 'service-role-test',
    fetchFn,
  });
  await store.createOrder({
    orderId: '11111111-2222-4333-8444-555555555555',
    provider: 'paystack',
    providerReference: null,
    productId: PRODUCT_ID,
    publicKey: 'abc',
    keyFingerprint: 'a'.repeat(64),
    status: 'pending',
    amount: AMOUNT,
    currency: CURRENCY,
    createdAt: '2026-12-22T00:00:00.000Z',
    paidAt: null,
    revokedAt: null,
  });
  assert.match(calls[0].url, /\/rest\/v1\/license_orders$/);
  assert.equal(calls[0].init.headers.apikey, 'service-role-test');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer service-role-test');
  const inserted = JSON.parse(calls[0].init.body);
  assert.equal(inserted.order_id, '11111111-2222-4333-8444-555555555555');
  assert.equal(inserted.key_fingerprint, 'a'.repeat(64));

  const paid = await store.markPaid(
    '11111111-2222-4333-8444-555555555555',
    '11111111-2222-4333-8444-555555555555',
    '2026-12-22T00:01:00.000Z',
  );
  assert.equal(paid.status, 'paid');
  assert.match(calls[1].url, /status=eq\.pending/);
  assert.equal(calls[1].init.method, 'PATCH');
});

test('token helper binds order, fingerprint and product and rejects tampering', () => {
  const signing = crypto.generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
  const orderId = crypto.randomUUID();
  const fingerprint = 'b'.repeat(64);
  const token = issueEntitlementToken(
    {orderId, fingerprint, productId: PRODUCT_ID, issuedAt: 1_800_000_000},
    signing.privateKey,
  );
  const payload = verifyServerPayload(token, signing.publicKey);
  const parsed = parseEntitlementPayload(payload);
  assert.equal(parsed.orderId, orderId);
  assert.equal(parsed.fingerprint, fingerprint);
  assert.equal(parsed.productId, PRODUCT_ID);
  assert.equal(parseEntitlementPayload(payload.replace('paid', 'refunded')), null);

  const [payloadPart, signaturePart] = token.split('.');
  const tamperedPayload = Buffer.from(
    payload.replace(fingerprint, 'c'.repeat(64)),
    'utf8',
  ).toString('base64url');
  assert.equal(
    verifyServerPayload(`${tamperedPayload}.${signaturePart}`, signing.publicKey),
    null,
  );

  const other = crypto.generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
  assert.equal(verifyServerPayload(token, other.publicKey), null);
  assert.equal(parseEntitlementPayload(payload.replace(/^v1/, 'v2')), null);
  assert.ok(payloadPart.length > 20);
});

test('env config validates required values and chooses Paystack only when configured', () => {
  const signing = crypto.generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
  const privateKeyB64 = signing.privateKey
    .export({type: 'pkcs8', format: 'der'})
    .toString('base64');
  const baseEnv = {
    PUBLIC_BASE_URL: BASE,
    PRICE_AMOUNT: String(AMOUNT),
    PRICE_CURRENCY: CURRENCY,
    SUPABASE_URL: 'https://project.supabase.co',
    SUPABASE_SERVICE_ROLE_KEY: 'service-role-test',
    LICENSE_SIGNING_PRIVATE_KEY: privateKeyB64,
  };
  const parsedKey = parseSigningPrivateKey(privateKeyB64);
  assert.equal(parsedKey.asymmetricKeyType, 'ec');

  const withoutPayments = loadLicenseConfigFromEnv(baseEnv);
  assert.equal(withoutPayments.paymentProvider.isConfigured(), false);
  assert.equal(withoutPayments.paymentProvider.id, 'not_connected');

  const withPaystack = loadLicenseConfigFromEnv({
    ...baseEnv,
    PAYMENT_PROVIDER: 'paystack',
    PAYSTACK_SECRET_KEY: 'sk_test_example',
  });
  assert.equal(withPaystack.paymentProvider.isConfigured(), true);
  assert.equal(withPaystack.paymentProvider.id, 'paystack');

  assert.throws(
    () => loadLicenseConfigFromEnv({...baseEnv, PUBLIC_BASE_URL: ''}),
    err => err instanceof LicenseError && err.code === 'config_error',
  );
  assert.throws(
    () => loadLicenseConfigFromEnv({...baseEnv, PRICE_AMOUNT: '0'}),
    err => err instanceof LicenseError && err.code === 'config_error',
  );
});
