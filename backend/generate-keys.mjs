#!/usr/bin/env node
/**
 * Generate an EC P-256 signing key pair for the direct-APK licence backend.
 *
 *   node backend/generate-keys.mjs
 *
 * Put LICENSE_SIGNING_PRIVATE_KEY only in the backend's secret environment.
 * Build the Android app with the public value:
 *   QUICKRECHARGE_LICENSE_PUBLIC_KEY=<LICENSE_SIGNING_PUBLIC_KEY>
 * (or -PquickrechargeLicensePublicKey=...). Keep the private key out of the
 * repo, the APK and chat.
 */

import crypto from 'node:crypto';

const {publicKey, privateKey} = crypto.generateKeyPairSync('ec', {
  namedCurve: 'prime256v1',
});
const privateDer = privateKey.export({type: 'pkcs8', format: 'der'});
const publicDer = publicKey.export({type: 'spki', format: 'der'});

process.stdout.write(
  [
    `LICENSE_SIGNING_PRIVATE_KEY=${privateDer.toString('base64')}`,
    `LICENSE_SIGNING_PUBLIC_KEY=${publicDer.toString('base64')}`,
    '',
  ].join('\n'),
);
