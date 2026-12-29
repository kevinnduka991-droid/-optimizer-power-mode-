import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const {handler} = require('../../website-functions/support-chat.js');

function invoke(event = {}) {
  return handler({
    httpMethod: 'POST',
    headers: {
      host: 'quickreecharge.com',
      origin: 'https://quickreecharge.com',
      'x-nf-client-connection-ip': '203.0.113.10',
    },
    body: JSON.stringify({messages: [{role: 'user', content: 'How does Power Mode work?'}]}),
    isBase64Encoded: false,
    ...event,
  });
}

function withEnv(values, fn) {
  const keys = [
    'OPENAI_BASE_URL',
    'OPENAI_API_KEY',
    'NETLIFY_AI_GATEWAY_KEY',
    'NETLIFY_AI_GATEWAY_BASE_URL',
    'NETLIFY_AI_GATEWAY_URL',
    'SUPPORT_CHAT_MODEL',
    'SUPPORT_CHAT_FALLBACK_BASE_URL',
    'SUPPORT_CHAT_FALLBACK_API_KEY',
    'SUPPORT_CHAT_FALLBACK_MODEL',
  ];
  const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  for (const key of keys) {
    if (values[key] === undefined) delete process.env[key];
    else process.env[key] = values[key];
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const key of keys) {
        if (previous[key] === undefined) delete process.env[key];
        else process.env[key] = previous[key];
      }
    });
}

test('support chat answers CORS preflight and rejects unsupported methods', async () => {
  const options = await invoke({httpMethod: 'OPTIONS', body: ''});
  assert.equal(options.statusCode, 204);
  assert.equal(options.headers['Cache-Control'], 'no-store');

  const get = await invoke({httpMethod: 'GET', body: ''});
  assert.equal(get.statusCode, 405);
  assert.equal(JSON.parse(get.body).error, 'method_not_allowed');
});

test('support chat rejects cross-origin callers and empty conversations', async () => {
  const crossOrigin = await invoke({headers: {host: 'quickreecharge.com', origin: 'https://evil.example'}});
  assert.equal(crossOrigin.statusCode, 403);
  assert.equal(JSON.parse(crossOrigin.body).error, 'forbidden_origin');

  const empty = await invoke({body: JSON.stringify({messages: []}), headers: {host: 'quickreecharge.com', origin: 'https://quickreecharge.com', 'x-nf-client-connection-ip': '203.0.113.11'}});
  assert.equal(empty.statusCode, 400);
  assert.equal(JSON.parse(empty.body).error, 'empty_message');

  const invalid = await invoke({body: '{nope', headers: {host: 'quickreecharge.com', origin: 'https://quickreecharge.com', 'x-nf-client-connection-ip': '203.0.113.12'}});
  assert.equal(invalid.statusCode, 400);
  assert.equal(JSON.parse(invalid.body).error, 'invalid_json');
});

test('support chat uses the keyless public AI fallback when gateway credentials are absent', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({url, options});
    return {ok: true, status: 200, json: async () => ({choices: [{message: {content: '  Public fallback reply.  '}}]})};
  };
  try {
    await withEnv(
      {
        OPENAI_BASE_URL: '',
        OPENAI_API_KEY: '',
        NETLIFY_AI_GATEWAY_KEY: '',
        NETLIFY_AI_GATEWAY_BASE_URL: '',
        NETLIFY_AI_GATEWAY_URL: '',
        SUPPORT_CHAT_MODEL: '',
        SUPPORT_CHAT_FALLBACK_BASE_URL: '',
        SUPPORT_CHAT_FALLBACK_API_KEY: '',
        SUPPORT_CHAT_FALLBACK_MODEL: '',
      },
      async () => {
        const res = await invoke({
          headers: {
            host: 'quickreecharge.com',
            origin: 'https://quickreecharge.com',
            'x-nf-client-connection-ip': '203.0.113.13',
          },
        });
        assert.equal(res.statusCode, 200);
        assert.deepEqual(JSON.parse(res.body), {ok: true, reply: 'Public fallback reply.'});
      },
    );
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://ai-gateway.kilo.ai/api/v1/chat/completions');
    assert.equal(calls[0].options.headers.Authorization, undefined);
    assert.equal(JSON.parse(calls[0].options.body).model, 'upstage/solar-mini-4-5-free');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('support chat reports assistant unavailable or rate-limited when the AI provider fails', async () => {
  const originalFetch = globalThis.fetch;
  const headers = {
    host: 'quickreecharge.com',
    origin: 'https://quickreecharge.com',
    'x-nf-client-connection-ip': '203.0.113.16',
  };
  try {
    await withEnv(
      {
        OPENAI_BASE_URL: '',
        OPENAI_API_KEY: '',
        NETLIFY_AI_GATEWAY_KEY: '',
        NETLIFY_AI_GATEWAY_BASE_URL: '',
        NETLIFY_AI_GATEWAY_URL: '',
      },
      async () => {
        globalThis.fetch = async () => ({ok: false, status: 500, json: async () => ({})});
        let res = await invoke({headers});
        assert.equal(res.statusCode, 502);
        assert.equal(JSON.parse(res.body).error, 'assistant_unavailable');

        globalThis.fetch = async () => ({ok: false, status: 429, json: async () => ({})});
        res = await invoke({headers: {...headers, 'x-nf-client-connection-ip': '203.0.113.17'}});
        assert.equal(res.statusCode, 429);
        assert.equal(JSON.parse(res.body).error, 'rate_limited');

        globalThis.fetch = async () => {
          throw new TypeError('network down');
        };
        res = await invoke({headers: {...headers, 'x-nf-client-connection-ip': '203.0.113.18'}});
        assert.equal(res.statusCode, 502);
        assert.equal(JSON.parse(res.body).error, 'assistant_unavailable');
      },
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('support chat public fallback honours an explicit key and model override', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({url, options});
    return {ok: true, status: 200, json: async () => ({choices: [{message: {content: 'Fallback key reply.'}}]})};
  };
  try {
    await withEnv(
      {
        OPENAI_BASE_URL: '',
        OPENAI_API_KEY: '',
        NETLIFY_AI_GATEWAY_KEY: '',
        NETLIFY_AI_GATEWAY_BASE_URL: '',
        NETLIFY_AI_GATEWAY_URL: '',
        SUPPORT_CHAT_FALLBACK_BASE_URL: 'https://fallback.example.test',
        SUPPORT_CHAT_FALLBACK_API_KEY: 'fallback-test-key',
        SUPPORT_CHAT_FALLBACK_MODEL: 'fallback-model-test',
      },
      async () => {
        const res = await invoke({
          headers: {
            host: 'quickreecharge.com',
            origin: 'https://quickreecharge.com',
            'x-nf-client-connection-ip': '203.0.113.19',
          },
        });
        assert.equal(res.statusCode, 200);
      },
    );
    assert.equal(calls[0].url, 'https://fallback.example.test/v1/chat/completions');
    assert.equal(calls[0].options.headers.Authorization, 'Bearer fallback-test-key');
    assert.equal(JSON.parse(calls[0].options.body).model, 'fallback-model-test');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('support chat calls Netlify AI Gateway with system facts and returns a reply', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({url, options});
    return {
      ok: true,
      status: 200,
      json: async () => ({choices: [{message: {content: '  Safe mode works without accessibility.  '}}]}),
    };
  };
  try {
    await withEnv(
      {
        OPENAI_BASE_URL: 'https://ai-gateway.example.test/v1/',
        OPENAI_API_KEY: 'gateway-test-key',
        NETLIFY_AI_GATEWAY_KEY: '',
        SUPPORT_CHAT_MODEL: '',
      },
      async () => {
        const res = await invoke({
          headers: {
            host: 'quickreecharge.com',
            origin: 'https://quickreecharge.com',
            'x-nf-client-connection-ip': '203.0.113.14',
          },
        });
        assert.equal(res.statusCode, 200);
        assert.deepEqual(JSON.parse(res.body), {
          ok: true,
          reply: 'Safe mode works without accessibility.',
        });
      },
    );
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://ai-gateway.example.test/v1/chat/completions');
    assert.equal(calls[0].options.headers.Authorization, 'Bearer gateway-test-key');
    const body = JSON.parse(calls[0].options.body);
    assert.equal(body.model, 'gpt-4o-mini');
    assert.equal(body.messages[0].role, 'system');
    assert.match(body.messages[0].content, /never claim other brands or models were tested by us/i);
    assert.match(body.messages[0].content, /14\.9% versus Power Mode off/);
    assert.match(body.messages[0].content, /not 10 extra hours/);
    assert.doesNotMatch(body.messages[0].content, /A\/B drain test is still in progress|last 10 hours longer/);
    assert.equal(body.messages[1].role, 'user');
    assert.equal(body.messages[1].content, 'How does Power Mode work?');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('support chat accepts the generic Netlify AI Gateway pair when provider vars are absent', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({url, options});
    return {ok: true, status: 200, json: async () => ({choices: [{message: {content: 'Generic gateway reply.'}}]})};
  };
  try {
    await withEnv(
      {
        NETLIFY_AI_GATEWAY_BASE_URL: 'https://gateway.example.test',
        NETLIFY_AI_GATEWAY_KEY: 'generic-gateway-key',
        OPENAI_BASE_URL: '',
        OPENAI_API_KEY: '',
      },
      async () => {
        const res = await invoke({
          headers: {
            host: 'quickreecharge.com',
            origin: 'https://quickreecharge.com',
            'x-nf-client-connection-ip': '203.0.113.15',
          },
        });
        assert.equal(res.statusCode, 200);
        assert.equal(JSON.parse(res.body).reply, 'Generic gateway reply.');
      },
    );
    assert.equal(calls[0].url, 'https://gateway.example.test/v1/chat/completions');
    assert.equal(calls[0].options.headers.Authorization, 'Bearer generic-gateway-key');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('support chat rate-limits repeated requests from one client', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    json: async () => ({choices: [{message: {content: 'Rate limit test reply.'}}]}),
  });
  try {
    await withEnv(
      {
        OPENAI_BASE_URL: '',
        OPENAI_API_KEY: '',
        NETLIFY_AI_GATEWAY_KEY: '',
        NETLIFY_AI_GATEWAY_BASE_URL: '',
        NETLIFY_AI_GATEWAY_URL: '',
      },
      async () => {
        const headers = {
          host: 'quickreecharge.com',
          origin: 'https://quickreecharge.com',
          'x-nf-client-connection-ip': '198.51.100.55',
        };
        for (let i = 0; i < 15; i += 1) {
          const res = await invoke({headers});
          assert.equal(res.statusCode, 200);
        }
        const limited = await invoke({headers});
        assert.equal(limited.statusCode, 429);
        assert.equal(JSON.parse(limited.body).error, 'rate_limited');
      },
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
