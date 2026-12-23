/**
 * Netlify Functions adapter for the QuickRecharge licence backend.
 *
 * The real HTTP handler in backend/licensing.mjs already contains all routes,
 * validation and signing logic. This adapter translates a Netlify event into
 * a Node request/response pair, runs that handler, and turns the captured
 * response back into a Netlify Function result.
 *
 * The deploy zip contains this file as api.js plus a copy of
 * backend/licensing.mjs as licensing.mjs. In the repo, ./licensing.mjs is a
 * one-line re-export shim so the same code can be tested locally.
 */

'use strict';

const {Readable} = require('node:stream');

function jsonResult(statusCode, payload) {
  const body = JSON.stringify(payload);
  return {
    statusCode,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
    body,
    isBase64Encoded: false,
  };
}

function normalizeHeaders(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') {
    return out;
  }
  for (const [key, value] of Object.entries(raw)) {
    if (value === undefined || value === null) {
      continue;
    }
    out[String(key).toLowerCase()] = Array.isArray(value) ? value.join(', ') : String(value);
  }
  return out;
}

function buildQuery(event) {
  if (typeof event.rawQuery === 'string' && event.rawQuery.length > 0) {
    return event.rawQuery;
  }
  const multi = event.multiValueQueryStringParameters;
  if (multi && typeof multi === 'object') {
    const params = new URLSearchParams();
    for (const [key, values] of Object.entries(multi)) {
      for (const value of Array.isArray(values) ? values : [values]) {
        params.append(key, String(value));
      }
    }
    const encoded = params.toString();
    return encoded;
  }
  const single = event.queryStringParameters;
  if (single && typeof single === 'object') {
    return new URLSearchParams(single).toString();
  }
  return '';
}

function makeRequest(event) {
  const bodyText = typeof event.body === 'string' ? event.body : '';
  const body = bodyText
    ? Buffer.from(bodyText, event.isBase64Encoded ? 'base64' : 'utf8')
    : Buffer.alloc(0);
  const req = Readable.from(body.length ? [body] : []);
  const query = buildQuery(event);
  const path = event.path || '/';
  req.method = String(event.httpMethod || event.method || 'GET').toUpperCase();
  req.url = query ? `${path}?${query}` : path;
  req.headers = normalizeHeaders(event.headers);
  req.httpVersion = '1.1';
  req.socket = {remoteAddress: req.headers['x-nf-client-connection-ip'] || ''};
  return req;
}

function makeResponse() {
  const headers = {};
  const chunks = [];
  const res = {
    statusCode: 200,
    headersSent: false,
    writeHead(statusCode, reasonOrHeaders, maybeHeaders) {
      res.statusCode = Number(statusCode) || 200;
      let headerSource = reasonOrHeaders;
      if (typeof reasonOrHeaders === 'string') {
        headerSource = maybeHeaders;
      }
      for (const [key, value] of Object.entries(headerSource || {})) {
        if (Array.isArray(value)) {
          headers[String(key).toLowerCase()] = value.join(', ');
        } else if (value !== undefined && value !== null) {
          headers[String(key).toLowerCase()] = String(value);
        }
      }
      res.headersSent = true;
      return res;
    },
    setHeader(key, value) {
      headers[String(key).toLowerCase()] = Array.isArray(value)
        ? value.join(', ')
        : String(value);
    },
    getHeader(key) {
      return headers[String(key).toLowerCase()];
    },
    removeHeader(key) {
      delete headers[String(key).toLowerCase()];
    },
    write(chunk, encoding, callback) {
      if (typeof encoding === 'function') {
        callback = encoding;
        encoding = undefined;
      }
      if (chunk !== undefined && chunk !== null) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), encoding || 'utf8'));
      }
      if (typeof callback === 'function') {
        callback();
      }
      return true;
    },
    end(chunk, encoding, callback) {
      if (typeof chunk === 'function') {
        callback = chunk;
        chunk = undefined;
        encoding = undefined;
      } else if (typeof encoding === 'function') {
        callback = encoding;
        encoding = undefined;
      }
      if (chunk !== undefined && chunk !== null) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), encoding || 'utf8'));
      }
      res.headersSent = true;
      if (typeof callback === 'function') {
        callback();
      }
      return res;
    },
    bodyBuffer() {
      return Buffer.concat(chunks);
    },
    toResult() {
      return {
        statusCode: res.statusCode,
        headers,
        body: res.bodyBuffer().toString('utf8'),
        isBase64Encoded: false,
      };
    },
  };
  return res;
}

async function defaultBuildHandler(env) {
  const {
    createLicenseHandler,
    loadLicenseConfigFromEnv,
    SupabaseLicenseStore,
  } = await import('./licensing.mjs');
  const config = loadLicenseConfigFromEnv(env);
  const store = new SupabaseLicenseStore({
    url: config.supabaseUrl,
    serviceKey: config.supabaseServiceKey,
  });
  return createLicenseHandler({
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
}

function createNetlifyHandler(options = {}) {
  const env = options.env || process.env;
  const buildHandler = options.buildHandler || defaultBuildHandler;
  let handlerPromise = null;

  async function getHandler() {
    if (!handlerPromise) {
      handlerPromise = Promise.resolve()
        .then(() => buildHandler(env))
        .catch(error => {
          handlerPromise = null;
          throw error;
        });
    }
    return handlerPromise;
  }

  return async function netlifyLicenseHandler(event) {
    let licenseHandler;
    try {
      licenseHandler = await getHandler();
    } catch (err) {
      console.error('[quickrecharge-license] configuration error:', err?.code || err?.name || 'config');
      return jsonResult(503, {
        ok: false,
        error: err?.code || 'config_error',
        message: err?.message || 'The licence service is not configured yet.',
      });
    }

    const req = makeRequest(event || {});
    const res = makeResponse();
    try {
      await licenseHandler(req, res);
      return res.toResult();
    } catch (err) {
      console.error('[quickrecharge-license] unhandled error:', err?.name || 'error');
      return jsonResult(500, {
        ok: false,
        error: 'server_error',
        message: 'The licence server hit an error.',
      });
    }
  };
}

exports.createNetlifyHandler = createNetlifyHandler;
exports.handler = createNetlifyHandler();
