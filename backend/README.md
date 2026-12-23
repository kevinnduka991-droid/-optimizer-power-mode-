# QuickRecharge direct-APK licence backend

This is the Stage 5 server-side half of the chosen **direct-APK backend
checkout** route. The backend is now **hosted on Netlify** at
**https://quickrecharge-license.netlify.app** (status page at `/`, health at
`/health`). Hosting and signing are live, but **Paystack is not connected** and
**migration 004 is not applied live**, so `/health` currently reports
`providerConfigured: false` and `storeReady: false`, checkout refuses with
`503 provider_not_configured`, and release builds remain honestly locked.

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
  `license_orders` table with RLS and no client grants. **Not applied live yet.**

## Run tests

```bash
npm run test:license
```

## Deploy (Netlify hosting done; payments + database migration still pending)

**Current deployment (23 Dec 2026):** https://quickrecharge-license.netlify.app
on Kevin's Netlify account (site `quickrecharge-license`, id
`87e9aa6a-9560-497a-a793-f1c172a3efaa`). The status page is `/`; `/health`
returns JSON. Local server-side credentials live only in
`~/.config/quickrecharge/license-backend.env` (`chmod 600`), never in the repo.

Remaining to make paid unlock live:

1. Apply `supabase/migrations/004_license_orders.sql` to the Supabase project
   (SQL editor or `supabase db push`). Until then `/health` shows
   `storeReady: false` (the table is missing live). Create a Paystack account
   and get the test/live secret key.
2. Set Netlify environment variables `PAYMENT_PROVIDER=paystack` and
   `PAYSTACK_SECRET_KEY=<test or live key>`, then confirm `/health` shows
   `providerConfigured: true` and `storeReady: true`. The current price values
   (`PRICE_AMOUNT=50000`, `PRICE_CURRENCY=NGN`, `PRICE_LABEL=₦500`) are a
   placeholder pending Kevin's confirmed price.
3. Generate a signing key pair **once** (already generated for the Netlify
   deploy) and keep the private key only in the backend environment:

   ```bash
   node backend/generate-keys.mjs
   ```

   Set `LICENSE_SIGNING_PRIVATE_KEY` on the server. Pass
   `LICENSE_SIGNING_PUBLIC_KEY` to the app build as
   `QUICKRECHARGE_LICENSE_PUBLIC_KEY` (or
   `-PquickrechargeLicensePublicKey=...`), together with
   `QUICKRECHARGE_LICENSE_BACKEND_URL=https://quickrecharge-license.netlify.app`
   and optionally `QUICKRECHARGE_PRICE_LABEL=₦500`.

4. For a self-hosted Node 20+ HTTPS alternative, run `backend/server.mjs` with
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

5. In the Paystack dashboard set the webhook URL to
   `https://quickrecharge-license.netlify.app/v1/webhook/paystack`. The app
   build must be an HTTPS release build with the public signing key; `http://`
   is accepted only in debug builds for localhost.

**Netlify deployment notes:** the function is a legacy Netlify Function zip
containing `api.js` (CommonJS adapter) plus the real `backend/licensing.mjs` as
`licensing.mjs`; `_redirects` rewrites `/health`, `/v1/*` and `/checkout/*` to
`/.netlify/functions/api`. This account's free plan blocks non-draft deploy
creation with “Account credit usage exceeded”, so create a draft deploy, upload
static files and the function zip, then publish with
`POST /sites/{site_id}/deploys/{deploy_id}/restore`. On the free plan Netlify
also does not allow granular env scopes or secret env vars; values are stored
as site environment variables (server-side, never printed into logs or repo).

Without `PAYMENT_PROVIDER`/`PAYSTACK_SECRET_KEY` the backend reports
`providerConfigured: false` on `/health` and refuses checkout with
`503 provider_not_configured`. Without backend URL + signing public key in the
Android build, the app uses `UnavailableLicenseProvider` and stays locked.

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
