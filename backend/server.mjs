#!/usr/bin/env node
/**
 * Standalone HTTP entry point for the QuickRecharge direct-APK licence server.
 *
 * Required environment (never commit values):
 *   PUBLIC_BASE_URL              e.g. https://pay.quickrecharge.example
 *   SUPABASE_URL                 Supabase project URL
 *   SUPABASE_SERVICE_ROLE_KEY    server-only key (table license_orders, migration 004)
 *   LICENSE_SIGNING_PRIVATE_KEY  base64 PKCS8 DER EC P-256 (see generate-keys.mjs)
 *   PRICE_AMOUNT                 minor units, e.g. 50000 for NGN 500.00
 *   PRICE_CURRENCY               e.g. NGN
 * Optional:
 *   PORT (default 8787)
 *   PRICE_LABEL                  e.g. "₦500"
 *   PAYMENT_PROVIDER=paystack and PAYSTACK_SECRET_KEY=sk_test_... / sk_live_...
 *   ADMIN_TOKEN                  bearer token for POST /v1/admin/revoke
 *
 * If PAYMENT_PROVIDER is not configured the server still answers /health as
 * providerConfigured=false and refuses checkout (503). The app stays locked.
 */

import {createServer} from 'node:http';
import {
  createLicenseHandler,
  loadLicenseConfigFromEnv,
  SupabaseLicenseStore,
} from './licensing.mjs';

export function buildServer(env = process.env) {
  const config = loadLicenseConfigFromEnv(env);
  const store = new SupabaseLicenseStore({
    url: config.supabaseUrl,
    serviceKey: config.supabaseServiceKey,
  });
  const handler = createLicenseHandler({
    store,
    paymentProvider: config.paymentProvider,
    signingPrivateKey: config.signingPrivateKey,
    publicBaseUrl: config.publicBaseUrl,
    productId: config.productId,
    amount: config.amount,
    currency: config.currency,
    priceLabel: config.priceLabel,
    adminToken: config.adminToken,
  });
  return {server: createServer(handler), config};
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  try {
    const {server, config} = buildServer(process.env);
    server.listen(config.port, () => {
      process.stdout.write(`QuickRecharge licence backend listening on :${config.port}\n`);
    });
  } catch (err) {
    process.stderr.write(`Licence backend could not start: ${err.code || err.message}\n`);
    process.exit(1);
  }
}
