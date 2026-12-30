# QuickRecharge direct-APK licence backend

This is the Stage 5 server-side half of the chosen **direct-APK backend
checkout** route. The backend is **live on Netlify** at
**https://quickrecharge-license.netlify.app** (status page at `/`, health at
`/health`, current deploy `6b3584c3d280d196a07ca4f9`). Migration 004 is
applied live, the netlify site has a **Paystack test secret key** configured,
and `/health` reports `providerConfigured: true` and `storeReady: true` with
placeholder `priceLabel: "₦500"` (`50000` NGN minor units).

**Verified live 30 Dec 2026:** hosted checkout + Paystack test payment →
signed webhook → order `paid` → device-key challenge/claim → signed token
verified → app restore unlocked (Itel A673L, release APK CI `52718344448`);
offline relaunch stayed unlocked; backend admin revoke → Refresh licence
locked; uninstall + reinstall → locked with a new device key. **Still
pending before charging real money:** a live Paystack secret key, final
price/promo decision (₦500 is only a placeholder), and observing a real
Paystack `refund.processed` delivery end-to-end (a test refund was queued and
remained pending; admin revoke was used for the phone test). The Paystack
webhook endpoint must stay subscribed to `charge.success` and
`refund.processed`.

## What it does

1. The app generates an EC P-256 key pair in Android Keystore (private key
   never leaves the phone) and calls `POST /v1/checkout`.
2. The backend creates a `pending` order in `license_orders`, bound to the
   device public key and its SHA-256 fingerprint, and returns a hosted checkout
   URL (`/checkout/<orderId>`).
3. The buyer enters an email for the payment receipt; the backend starts a
   Paystack transaction with the order UUID as the reference. No app account is
   created, and the email is sent only to the payment provider.
4. Paystack calls `POST /v1/webhook/paystack`. The backend verifies the
   `x-paystack-signature` HMAC-SHA512 over the raw body, checks the order
   amount and currency, and marks the order `paid` (idempotently). The browser
   callback page alone never unlocks anything.
5. The app calls `POST /v1/challenge`, signs the short-lived challenge with its
   Keystore key, then calls `POST /v1/claim`. The backend verifies the device
   signature and returns an EC P-256 signed entitlement token bound to the
   order, product and device key fingerprint.
6. The app verifies the token offline with the signing public key embedded at
   build time and checks the fingerprint against the current install's
   Keystore key. Reinstalling destroys that key, so a fresh download stays
   locked and needs its own licence.
7. Refund/revocation (`refund.processed` webhook or `POST /v1/admin/revoke`)
   marks the order `revoked`; the next **Restore purchase** clears the local
   token. Offline tokens do not expire by themselves.

## Files

- `backend/licensing.mjs` — HTTP handler, token/challenge signing, Paystack
  adapter, Supabase REST store (service role, server-side only), plus a
  non-secret `/health` probe (`storeReady` checks the `license_orders` table).
- `backend/server.mjs` — standalone `node:http` entry point.
- `backend/generate-keys.mjs` — generates the EC P-256 signing key pair.
- `backend/test/licensing.test.mjs` — 13 automated tests covering checkout,
  webhook signatures, amount/currency checks, challenge expiry, device-key
  binding, revoked licences, Paystack HMAC verification, Supabase store
  requests and env validation.
- `backend/test/netlify.test.mjs` — 3 tests for the Netlify function adapter
  (health, JSON/base64/webhook routing, fail-closed missing config). **16
  backend tests total.**
- `netlify/functions/api.js` + `netlify/functions/licensing.mjs` — Netlify
  Functions adapter wrapping the same `createLicenseHandler`.
- `netlify/public/` — dark status page (live fetch of `/health`), `_redirects`
  for `/health`, `/v1/*` and `/checkout/*`, security headers and robots.
- `supabase/migrations/004_license_orders.sql` — service-role-only
  `license_orders` table with RLS and no client grants. **Applied live
  30 Dec 2026** (service-role select 200, anon select 401).

## Run tests

```bash
npm run test:license
```

## Deploy (live on Netlify; Paystack test mode)

**Current deployment (30 Dec 2026):** https://quickrecharge-license.netlify.app
on Kevin's Netlify account (site `quickrecharge-license`, id
`87e9aa6a-9560-497a-a793-f1c172a3efaa`; current deploy
`6b3584c3d280d196a07ca4f9`). The status page is `/`; `/health` returns JSON:

```json
{"ok":true,"service":"quickrecharge-license","provider":"paystack","providerConfigured":true,"store":"supabase","storeReady":true,"productId":"quickrecharge_lifetime","priceLabel":"₦500"}
```

Migration `004_license_orders.sql` is applied live (`license_orders` exists
with RLS; service-role select 200, anon select 401). Netlify environment has
`PAYMENT_PROVIDER=paystack`, the Paystack **test** secret key,
`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `LICENSE_SIGNING_PRIVATE_KEY`,
`PRICE_AMOUNT=50000`, `PRICE_CURRENCY=NGN`, `PRICE_LABEL=₦500`,
`PRODUCT_ID=quickrecharge_lifetime`, `PUBLIC_BASE_URL` and `ADMIN_TOKEN`.
Local server-side credentials live only in mode-600 files under
`~/.config/quickrecharge/` (`license-backend.env`, `paystack.env`,
`supabase.env`), never in the repo or app.

**Paystack webhook:** endpoint code `WHK_20259d1d`, URL exactly
`https://quickrecharge-license.netlify.app/v1/webhook/paystack` (no trailing
punctuation), subscribed to 16 events including `charge.success` and
`refund.processed`. The original dashboard value had a trailing `)` which
caused 404s; fixed via the Paystack Webhook Endpoints API on 30 Dec 2026 and
the failed `charge.success` event was resent and delivered HTTP 200.

**Release app build:** CI workflow `.github/workflows/android-build.yml`
committed `8f746aa` injects
`QUICKRECHARGE_LICENSE_BACKEND_URL=https://quickrecharge-license.netlify.app`,
the server's **public** signing key as `QUICKRECHARGE_LICENSE_PUBLIC_KEY`, and
`QUICKRECHARGE_PRICE_LABEL=₦500` into the release APK. Public key only;
`LICENSE_SIGNING_PRIVATE_KEY` stays server-side.

For a self-hosted Node 20+ HTTPS alternative, run `backend/server.mjs` with
the environment below:

| Variable | Purpose |
|---|---|
| `PUBLIC_BASE_URL` | Public HTTPS base URL of this backend |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only key; table `license_orders` |
| `LICENSE_SIGNING_PRIVATE_KEY` | Base64 PKCS8 DER EC P-256 private key |
| `PRICE_AMOUNT` | Price in minor units (e.g. `50000` = NGN 500.00) |
| `PRICE_CURRENCY` | Three-letter code (`NGN`) |
| `PRICE_LABEL` | Optional display label, e.g. `₦500` |
| `PAYMENT_PROVIDER=paystack` | Enables checkout |
| `PAYSTACK_SECRET_KEY` | Paystack test or live secret key |
| `ADMIN_TOKEN` | Random bearer token for `/v1/admin/revoke` |
| `PORT` | Default `8787` |

**Netlify deployment notes:** the function is a legacy Netlify Function zip
containing `api.js` (CommonJS adapter) plus the real `backend/licensing.mjs` as
`licensing.mjs`; `_redirects` rewrites `/health`, `/v1/*` and `/checkout/*` to
`/.netlify/functions/api`. This account's free plan blocks non-draft deploy
creation with “Account credit usage exceeded”, so create a draft deploy with
the file SHA-1 map and function zip SHA-256, upload the required function zip
to `PUT /deploys/{deploy_id}/functions/api?runtime=js`, poll until `ready`,
then publish with `POST /sites/{site_id}/deploys/{deploy_id}/restore`. On the
free plan Netlify also does not allow granular env scopes or secret env vars;
values are stored as site environment variables (server-side, never printed
into logs or repo).

Without `PAYMENT_PROVIDER`/`PAYSTACK_SECRET_KEY` the backend reports
`providerConfigured: false` on `/health` and refuses checkout with
`503 provider_not_configured`. Without backend URL + signing public key in the
Android build, the app uses `UnavailableLicenseProvider` and stays locked.

**Still pending before charging real money:** live Paystack secret key,
Kevin's final price/promo (₦500 is a placeholder), real refund/chargeback
`refund.processed` event observed live (backend parser handles
`data.transaction.reference`, `data.transaction_reference`,
`data.reference` and nested `data.data` references; admin revoke was verified
on the phone), release keystore and final application id.

## Security notes

- Never put `SUPABASE_SERVICE_ROLE_KEY`, `PAYSTACK_SECRET_KEY`,
  `LICENSE_SIGNING_PRIVATE_KEY` or `ADMIN_TOKEN` in the app, repo or chat.
- The app sends only its device public key and fingerprint for checkout, and
  only its public key + signed challenge for claim. No app usage data is sent.
- The token format is `base64url(payload).base64url(DER ECDSA signature)`
  signed with SHA-256 over the payload string. Payload:
  `v1|<orderId>|<fingerprint>|<productId>|paid|<issuedAtSec>`.
- A rooted phone can patch its own client checks; the backend still only
  issues tokens for the device key that paid. Client checks cannot be an
  absolute anti-tamper guarantee.
- The browser checkout is served over HTTPS only in production; mount the
  Node handler behind TLS or a TLS-terminating proxy.
