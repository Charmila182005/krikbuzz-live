const test = require('node:test');
const assert = require('node:assert/strict');
const { moderateChat, sanitizeProviderErrorBody } = require('../../src/ai/provider');

test('provider error sanitizer truncates and redacts secret-like text', () => {
  const secret = 'AIza1234567890SECRET';
  const sanitized = sanitizeProviderErrorBody(`GEMINI_API_KEY=${secret} key=another-secret ${'x'.repeat(600)}`);
  assert.doesNotMatch(sanitized, /AIza|GEMINI_API_KEY|another-secret/);
  assert.ok(sanitized.length <= 503);
  assert.match(sanitized, /\.\.\.$/);
});

test('abusive chat is rejected locally before provider availability', async () => {
  delete process.env.OPENROUTER_API_KEY;
  const result = await moderateChat('You are an idiot');
  assert.deepEqual(result, { allowed: false, unavailable: false });
});

test('missing moderation provider fails closed', async () => {
  delete process.env.OPENROUTER_API_KEY;
  const result = await moderateChat('Great match');
  assert.deepEqual(result, { allowed: false, unavailable: true });
});

test('configured moderation provider accepts explicit allow response', async () => {
  process.env.OPENROUTER_API_KEY = 'test-key';
  process.env.OPENROUTER_API_URL = 'http://mock-provider.test/moderation';
  const originalFetch = global.fetch;
  global.fetch = async (url, options) => {
    assert.equal(url, 'http://mock-provider.test/moderation');
    assert.match(options.body, /Great match/);
    return {
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'allow' } }],
      }),
    };
  };
  try {
    const result = await moderateChat('Great match');
    assert.deepEqual(result, { allowed: true, unavailable: false });
  } finally {
    global.fetch = originalFetch;
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.OPENROUTER_API_URL;
  }
});

test('configured moderation provider rejects explicit reject response', async () => {
  process.env.OPENROUTER_API_KEY = 'test-key';
  process.env.OPENROUTER_API_URL = 'http://mock-provider.test/moderation';
  const originalFetch = global.fetch;
  global.fetch = async () => ({
    ok: true,
    json: async () => ({
      choices: [{ message: { content: 'reject' } }],
    }),
  });
  try {
    const result = await moderateChat('Keep the match respectful');
    assert.deepEqual(result, { allowed: false, unavailable: false });
  } finally {
    global.fetch = originalFetch;
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.OPENROUTER_API_URL;
  }
});

test('default moderation provider uses OpenRouter and timeout', async () => {
  process.env.OPENROUTER_API_KEY = 'test-key';
  delete process.env.OPENROUTER_API_URL;
  const originalFetch = global.fetch;
  global.fetch = async (url, options) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.ok(options.signal instanceof AbortSignal);
    return {
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'allow' } }],
      }),
    };
  };
  try {
    const result = await moderateChat('Great match');
    assert.deepEqual(result, { allowed: true, unavailable: false });
  } finally {
    global.fetch = originalFetch;
    delete process.env.OPENROUTER_API_KEY;
  }
});

test('moderation provider unavailable on network failure fails closed', async () => {
  process.env.OPENROUTER_API_KEY = 'test-key';
  const originalFetch = global.fetch;
  global.fetch = async () => { throw new Error('provider unavailable'); };
  try {
    const result = await moderateChat('Great match');
    assert.deepEqual(result, { allowed: false, unavailable: true });
  } finally {
    global.fetch = originalFetch;
    delete process.env.OPENROUTER_API_KEY;
  }
});

test('HTTP provider failure logs status and sanitized truncated body', async () => {
  process.env.OPENROUTER_API_KEY = 'test-key';
  process.env.OPENROUTER_API_URL = 'http://mock-provider.test/moderation';
  const originalFetch = global.fetch;
  const originalError = console.error;
  const logs = [];
  console.error = (...args) => logs.push(args);
  global.fetch = async () => ({
    ok: false,
    status: 404,
    text: async () => `Model unavailable sk-or-v1-1234567890 ${'x'.repeat(600)}`,
  });
  try {
    const result = await moderateChat('Great match');
    assert.deepEqual(result, { allowed: false, unavailable: true });
    assert.equal(logs[0][0], 'OpenRouter HTTP error');
    assert.equal(logs[0][1].status, 404);
    assert.doesNotMatch(JSON.stringify(logs), /sk-or-v1-/);
    assert.ok(logs[0][1].body.length <= 503);
  } finally {
    console.error = originalError;
    global.fetch = originalFetch;
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.OPENROUTER_API_URL;
  }
});

test('network error logs an error code without secrets', async () => {
  process.env.OPENROUTER_API_KEY = 'test-key';
  process.env.OPENROUTER_API_URL = 'http://mock-provider.test/moderation';
  const originalFetch = global.fetch;
  const originalError = console.error;
  const logs = [];
  console.error = (...args) => logs.push(args);
  global.fetch = async () => {
    const error = new Error('connection failed');
    error.code = 'ENOTFOUND';
    throw error;
  };
  try {
    const result = await moderateChat('Great match');
    assert.deepEqual(result, { allowed: false, unavailable: true });
    assert.equal(logs[0][0], 'OpenRouter moderation unavailable');
    assert.equal(logs[0][1].code, 'ENOTFOUND');
    assert.doesNotMatch(JSON.stringify(logs), /test-key|authorization|OPENROUTER_API_KEY/i);
  } finally {
    console.error = originalError;
    global.fetch = originalFetch;
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.OPENROUTER_API_URL;
  }
});
