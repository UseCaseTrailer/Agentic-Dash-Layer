import test from 'node:test';
import assert from 'node:assert/strict';
import { seal, unseal, session, validOrigin } from '../lib/session.mjs';
import dataHandler from '../api/data.js';
import askHandler from '../api/ask.js';
const secret = 'fixture-secret-for-tests-only-not-a-real-credential';
const response = () => ({ headers: {}, statusCode: 0, setHeader(k, v) { this.headers[k] = v; }, status(n) { this.statusCode = n; return this; }, json(data) { this.data = data; return this; } });
test('session encryption authenticates ciphertext, expires and rejects invalid configuration', () => {
  const value = { token: 'fixture-token', exp: Date.now() + 10000, name: 'Example' }, encrypted = seal(value, secret);
  assert(!encrypted.includes(value.token)); assert.deepEqual(unseal(encrypted, secret), value);
  const tampered = Buffer.from(encrypted, 'base64url'); tampered[35] ^= 1;
  assert.equal(unseal(tampered.toString('base64url'), secret), null);
  assert.equal(unseal(encrypted, secret + 'wrong'), null);
  assert.equal(unseal(seal({ ...value, exp: 1 }, secret), secret), null);
  assert.throws(() => seal(value, 'short'));
});
test('same-origin checks reject cross-site credential submission', () => {
  assert(validOrigin({ headers: { origin: 'https://example.vercel.app', host: 'example.vercel.app' } }));
  assert(!validOrigin({ headers: { origin: 'https://attacker.example', host: 'example.vercel.app' } }));
  assert(!validOrigin({ headers: { host: 'example.vercel.app' } }));
});
test('unauthenticated API cannot return Asana or historical client data', async () => {
  for (const mode of ['asana', 'snapshot']) {
    const res = response(); await dataHandler({ method: 'GET', url: '/api/data?mode=' + mode, headers: {} }, res);
    assert.equal(res.statusCode, 401); assert(!res.data.invoices); assert.equal(res.headers['Cache-Control'], 'private, no-store, max-age=0');
  }
  const res = response(); await dataHandler({ method: 'GET', url: '/api/data?mode=sample', headers: {} }, res);
  assert.equal(res.statusCode, 200); assert(res.data.invoices.every(r => r.sample));
});
test('AI filters fabricated citations and never returns the credential', async () => {
  const saved = { secret: process.env.APP_SESSION_SECRET, gateway: process.env.AI_GATEWAY_API_KEY, fetch: globalThis.fetch };
  process.env.APP_SESSION_SECRET = secret; process.env.AI_GATEWAY_API_KEY = 'fixture-gateway';
  let payload;
  globalThis.fetch = async (_, options) => { payload = JSON.parse(options.body); return { ok: true, json: async () => ({ model: 'fixture-model', choices: [{ message: { content: JSON.stringify({ answer: 'Inspect the invoice evidence.', sourceIds: ['sample-invoice-0', 'fabricated-record'], nextSteps: ['Validate the billing terms.'] }) } }] }) }; };
  try {
    const token = 'fixture-asana-token';
    const req = { method: 'POST', url: '/api/ask', headers: { origin: 'https://example.vercel.app', host: 'example.vercel.app', 'content-type': 'application/json', cookie: 'ash_session=' + seal({ token, exp: Date.now() + 60000 }, secret) }, body: { question: 'Invoice D101', mode: 'sample' } };
    const res = response(); await askHandler(req, res);
    assert.equal(res.statusCode, 200); assert.equal(res.data.sources.length, 1);
    assert.equal(res.data.sources[0].id, 'sample-invoice-0');
    assert(!JSON.stringify(res.data).includes(token)); assert(!JSON.stringify(payload).includes(token));
    assert(payload.messages[0].content.includes('Never add review exposure'));
    assert.equal(session(req).token, token);
  } finally {
    globalThis.fetch = saved.fetch;
    if (saved.secret === undefined) delete process.env.APP_SESSION_SECRET; else process.env.APP_SESSION_SECRET = saved.secret;
    if (saved.gateway === undefined) delete process.env.AI_GATEWAY_API_KEY; else process.env.AI_GATEWAY_API_KEY = saved.gateway;
  }
});
