import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';

import {
  PRODUCT_ID,
  MemoryLicenseStore,
  UnavailablePaymentProvider,
  publicKeyFingerprint,
} from '../licensing.mjs';

const require = createRequire(import.meta.url);
const {createNetlifyHandler} = require('../../netlify/functions/api.js');

class FakeProvider {
  constructor() {
    this.id = 'paystack';
  }

  isConfigured() {
    return true;
  }

  async initialize(request) {
    return {authorizationUrl: `https://pay.example.test/pay/${request.orderId}`};
  }

  verifyWebhook(headers, rawBody) {
    assert.equal(headers['x-paystack-signature'], 'valid');
    const payload = JSON.parse(rawBody.toString('utf8'));
    return {
      type: 'paid',
      orderId: payload.data.reference,
      providerReference: payload.data.reference,
      amount: payload.data.amount,
      currency: payload.data.currency,
    };
  }
}

function makeDevice() {
  const {publicKey} = crypto.generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
  const der = publicKey.export({type: 'spki', format: 'der'});
  return {
    publicKeyB64: der.toString('base64'),
    fingerprint: publicKeyFingerprint(der),
  };
}

function makeNetlifyHandler(paymentProvider = new UnavailablePaymentProvider()) {
  const {createLicenseHandler} = require('../licensing.mjs');
  const signing = crypto.generateKeyPairSync('ec', {namedCurve: 'prime256v1'});
  const store = new MemoryLicenseStore();
  return createNetlifyHandler({
    env: {},
    buildHandler: () =>
      createLicenseHandler({
        store,
        paymentProvider,
        signingPrivateKey: signing.privateKey,
        publicBaseUrl: 'https://pay.example.test',
        productId: PRODUCT_ID,
        amount: 50000,
        currency: 'NGN',
        priceLabel: 'NGN 500',
        adminToken: 'admin-secret',
      }),
  });
}

function invoke(handler, event) {
  return handler({
    httpMethod: 'GET',
    headers: {},
    body: null,
    isBase64Encoded: false,
    ...event,
  });
}

test('Netlify adapter maps /health through the licence handler', async () => {
  const handler = makeNetlifyHandler();
  const result = await invoke(handler, {path: '/health'});
  assert.equal(result.statusCode, 200);
  assert.equal(result.headers['content-type'], 'application/json; charset=utf-8');
  assert.equal(result.isBase64Encoded, false);
  const data = JSON.parse(result.body);
  assert.equal(data.ok, true);
  assert.equal(data.service, 'quickrecharge-license');
  assert.equal(data.providerConfigured, false);
  assert.equal(data.storeReady, true);
  assert.equal(data.priceLabel, 'NGN 500');
});

test('Netlify adapter handles JSON, base64 bodies, rewrites and webhooks', async () => {
  const provider = new FakeProvider();
  const handler = makeNetlifyHandler(provider);
  const device = makeDevice();
  const checkoutBody = JSON.stringify({
    productId: PRODUCT_ID,
    publicKey: device.publicKeyB64,
    keyFingerprint: device.fingerprint,
  });
  const checkout = await invoke(handler, {
    path: '/v1/checkout',
    httpMethod: 'POST',
    headers: {'content-type': 'application/json'},
    body: Buffer.from(checkoutBody, 'utf8').toString('base64'),
    isBase64Encoded: true,
  });
  assert.equal(checkout.statusCode, 200, checkout.body);
  const order = JSON.parse(checkout.body);
  assert.equal(order.ok, true);
  assert.match(order.checkoutUrl, /\/checkout\//);

  const page = await invoke(handler, {path: `/checkout/${order.orderId}`});
  assert.equal(page.statusCode, 200);
  assert.match(page.headers['content-type'], /text\/html/);
  assert.match(page.headers['content-security-policy'], /default-src 'none'/);
  assert.match(page.body, /NGN 500/);

  const webhookBody = JSON.stringify({
    event: 'charge.success',
    data: {reference: order.orderId, amount: 50000, currency: 'NGN'},
  });
  const webhook = await invoke(handler, {
    path: '/v1/webhook/paystack',
    httpMethod: 'POST',
    headers: {'X-Paystack-Signature': 'valid', 'content-type': 'application/json'},
    body: webhookBody,
    isBase64Encoded: false,
  });
  assert.equal(webhook.statusCode, 200, webhook.body);
  assert.equal(JSON.parse(webhook.body).status, 'paid');
});

test('Netlify adapter fails closed with a clear 503 when config is missing', async () => {
  const handler = createNetlifyHandler({
    env: {},
    buildHandler: () => {
      const err = new Error('Signing key is not configured.');
      err.code = 'signing_key_missing';
      throw err;
    },
  });
  const result = await invoke(handler, {path: '/health'});
  assert.equal(result.statusCode, 503);
  const data = JSON.parse(result.body);
  assert.equal(data.ok, false);
  assert.equal(data.error, 'signing_key_missing');
});
