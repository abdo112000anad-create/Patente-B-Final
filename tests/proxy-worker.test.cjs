'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { webcrypto } = require('node:crypto');
const root = path.resolve(__dirname, '..');
const project = '268043467624';
const firebaseProjectId = 'patente-b-arabic';
const appId = '1:268043467624:android:fbc12e96aa0f2fa3edf4dd';
const b64u = value => Buffer.from(value).toString('base64url');
const header = value => ({ 'content-type': 'application/json', ...value });
let worker, DOClass, verifyAppCheck, verifyFirebaseIdToken, privateKey, publicJwk, now;
async function loadWorker() {
  if (worker) return;
  const filename = path.join(root, 'worker/index.mjs');
  const source = fs.readFileSync(filename, 'utf8');
  const summary = fs.readFileSync(path.join(root, 'public/assets/codice_strada_summary.txt'), 'utf8');
  const transformed = source.replace(/^import roadCodeSummary from .*;\s*$/m, `const roadCodeSummary = ${JSON.stringify(summary)};`);
  assert.notEqual(transformed, source, 'expected the canonical summary text module import');
  const module = await import(`data:text/javascript;base64,${Buffer.from(transformed).toString('base64')}`);
  worker = module.default;
  DOClass = module.QuotaDurableObject;
  verifyAppCheck = module.verifyAppCheck;
  verifyFirebaseIdToken = module.verifyFirebaseIdToken;
  const pair = await webcrypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  privateKey = pair.privateKey;
  publicJwk = await webcrypto.subtle.exportKey('jwk', pair.publicKey);
  publicJwk.kid = 'offline-test-key'; publicJwk.alg = 'RS256'; publicJwk.use = 'sig';
  now = Date.now();
}
async function token(claims = {}) {
  const h = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: publicJwk.kid }));
  const p = b64u(JSON.stringify({ iss: `https://firebaseappcheck.googleapis.com/${project}`, aud: `projects/${project}`, sub: appId, iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + 300, ...claims }));
  const input = `${h}.${p}`;
  const sig = await webcrypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, Buffer.from(input));
  return `${input}.${b64u(sig)}`;
}
async function authToken(claims = {}) {
  const h = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT', kid: publicJwk.kid }));
  const iat = Math.floor(now / 1000);
  const p = b64u(JSON.stringify({ iss: `https://securetoken.google.com/${firebaseProjectId}`, aud: firebaseProjectId, sub: 'firebase-user-123', user_id: 'firebase-user-123', auth_time: iat - 60, iat, exp: iat + 3600, ...claims }));
  const input = `${h}.${p}`;
  const sig = await webcrypto.subtle.sign('RSASSA-PKCS1-v1_5', privateKey, Buffer.from(input));
  return `${input}.${b64u(sig)}`;
}
function mockLimiter({ allow = true, fail = false } = {}) {
  const calls = [];
  return { calls, binding: { idFromName: name => name, get: id => ({ fetch: async (_url, init) => {
    calls.push({ id, body: JSON.parse(init.body) });
    if (fail) throw new Error('offline stub failure');
    return Response.json({ allowed: allow });
  } }) } };
}
function env(overrides = {}) {
  const limiter = mockLimiter();
  return { value: { GEMINI_API_KEY: 'secret-test-only', APP_CHECK_APP_ID: appId, FIREBASE_PROJECT_ID: firebaseProjectId, RATE_LIMITER: limiter.binding, ...overrides }, limiter };
}
function appFetch(fetcher) {
  return async (url, init) => {
    if (url === 'https://firebaseappcheck.googleapis.com/v1/jwks' || url === 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com') return Response.json({ keys: [publicJwk] });
    return fetcher(url, init);
  };
}
async function request({ tokenValue, idTokenValue, body = { question: 'ما حد السرعة في الطريق السريع؟' }, contentType = 'application/json', extraHeaders = {} } = {}) {
  const h = { 'content-type': contentType, 'CF-Connecting-IP': '203.0.113.10', ...extraHeaders };
  if (tokenValue) h['X-Firebase-AppCheck'] = tokenValue;
  if (idTokenValue) h.Authorization = `Bearer ${idTokenValue}`;
  return new Request('https://worker.example/ask', { method: 'POST', headers: h, body: typeof body === 'string' ? body : JSON.stringify(body) });
}
test('fails closed when secret, App Check config or limiter binding is missing', async () => {
  await loadWorker();
  for (const missing of [{ GEMINI_API_KEY: '' }, { APP_CHECK_APP_ID: '' }, { FIREBASE_PROJECT_ID: '' }, { RATE_LIMITER: undefined }]) {
    const cfg = env(missing).value;
    const response = await worker.fetch(await request(), cfg);
    assert.equal(response.status, 503);
  }
});
test('rejects wrong methods, content types, malformed, oversized and out-of-range questions', async () => {
  await loadWorker();
  const cfg = env().value;
  assert.equal((await worker.fetch(new Request('https://worker.example/ask', { method: 'GET' }), cfg)).status, 405);
  const cases = [
    await request({ contentType: 'text/plain' }), await request({ body: '{' }),
    await request({ body: { question: '' } }), await request({ body: { question: 'x'.repeat(201) } }),
    await request({ body: { question: 'ok', other: 'x'.repeat(5000) } }),
    await request({ body: { question: 7 } }),
  ];
  for (const req of cases) assert.equal((await worker.fetch(req, cfg)).status, 400);
});
test('serves only the exact /ask route and rejects other paths before quota or upstream', async () => {
  await loadWorker();
  const setup = env();
  for (const url of ['https://worker.example/', 'https://worker.example/other', 'https://worker.example/ask?next=other']) {
    const req = new Request(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: 'سؤال صالح' }) });
    assert.equal((await worker.fetch(req, setup.value)).status, 404, url);
  }
  assert.equal(setup.limiter.calls.length, 0);
});
test('stream body limit cancels as soon as bytes exceed the cap, without buffering the rest', async () => {
  await loadWorker();
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(4097));
      // If the reader drains past the first over-limit chunk, this extra chunk is observed.
      controller.enqueue(new Uint8Array(1024));
    },
    cancel() { cancelled = true; },
  });
  const req = new Request('https://worker.example/ask', { method: 'POST', headers: { 'content-type': 'application/json', 'CF-Connecting-IP': '203.0.113.10' }, body: stream, duplex: 'half' });
  assert.equal((await worker.fetch(req, env().value)).status, 400);
  assert.equal(cancelled, true);
});
test('App Check verifies signature, RS256/JWT header, project issuer/audience, expiry and exact app id', async () => {
  await loadWorker();
  const valid = await token();
  const jwks = async url => url === 'https://firebaseappcheck.googleapis.com/v1/jwks' ? Response.json({ keys: [publicJwk] }) : new Response('', { status: 500 });
  assert.ok(await verifyAppCheck(valid, { APP_CHECK_APP_ID: appId }, jwks, now));
  for (const bad of [
    await token({ iss: 'wrong' }), await token({ aud: 'wrong' }),
    await token({ exp: Math.floor(now / 1000) - 1 }), await token({ sub: 'wrong-app' }),
    await token({ app_id: 'wrong-app' }),
  ]) assert.equal(await verifyAppCheck(bad, { APP_CHECK_APP_ID: appId }, jwks, now), null);
  const parts = valid.split('.');
  const badHeader = `${b64u(JSON.stringify({ alg: 'none', typ: 'JWT', kid: publicJwk.kid }))}.${parts[1]}.${parts[2]}`;
  assert.equal(await verifyAppCheck(badHeader, { APP_CHECK_APP_ID: appId }, jwks, now), null);
  assert.equal(await verifyAppCheck(await token({ exp: Math.floor(now / 1000) + 1000 }), { APP_CHECK_APP_ID: appId }, async () => new Response('', { status: 503 }), now + 6 * 60_000), null);
  assert.equal(await verifyAppCheck(`${parts[0]}.${parts[1]}.${b64u('tampered')}`, { APP_CHECK_APP_ID: appId }, jwks, now), null);
});
test('Firebase Auth verifies its own JWKS, project, user identity, lifetime, auth_time and signature', async () => {
  await loadWorker();
  const valid = await authToken();
  const jwks = async url => url === 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com' ? Response.json({ keys: [publicJwk] }) : new Response('', { status: 500 });
  const claims = await verifyFirebaseIdToken(valid, { FIREBASE_PROJECT_ID: firebaseProjectId }, jwks, now);
  assert.equal(claims.sub, 'firebase-user-123');
  const nowSec = Math.floor(now / 1000);
  for (const bad of [
    await authToken({ iss: 'wrong' }), await authToken({ aud: 'wrong' }),
    await authToken({ sub: '' }), await authToken({ user_id: 'someone-else' }),
    await authToken({ exp: nowSec - 1 }), await authToken({ auth_time: nowSec + 120 }),
    await authToken({ iat: nowSec + 120 }), await authToken({ exp: nowSec + 7200 }),
  ]) assert.equal(await verifyFirebaseIdToken(bad, { FIREBASE_PROJECT_ID: firebaseProjectId }, jwks, now), null);
  const parts = valid.split('.');
  assert.equal(await verifyFirebaseIdToken(`${parts[0]}.${parts[1]}.${b64u('tampered')}`, { FIREBASE_PROJECT_ID: firebaseProjectId }, jwks, now), null);
});
test('missing or invalid Firebase Auth is rejected before App Check, quota, and Gemini', async () => {
  await loadWorker();
  const signedAppCheck = await token();
  const invalidAuth = await authToken({ aud: 'another-project' });
  const { value: cfg, limiter } = env();
  let upstreamCalls = 0;
  const original = global.fetch;
  global.fetch = appFetch(async () => { upstreamCalls++; return new Response('', { status: 500 }); });
  try {
    assert.equal((await worker.fetch(await request({ tokenValue: signedAppCheck }), cfg)).status, 401);
    assert.equal((await worker.fetch(await request({ tokenValue: signedAppCheck, idTokenValue: invalidAuth }), cfg)).status, 401);
    assert.equal((await worker.fetch(await request({ idTokenValue: await authToken() }), cfg)).status, 401);
    assert.equal(limiter.calls.length, 0);
    assert.equal(upstreamCalls, 0);
  } finally { global.fetch = original; }
});
test('quota is enforced independent of CORS; unavailable limiter fails closed', async () => {
  await loadWorker();
  const signed = await token();
  const auth = await authToken();
  const blocked = mockLimiter({ allow: false });
  const cfg = { GEMINI_API_KEY: 'secret-test-only', APP_CHECK_APP_ID: appId, FIREBASE_PROJECT_ID: firebaseProjectId, RATE_LIMITER: blocked.binding };
  const result = await worker.fetch(await request({ tokenValue: signed, idTokenValue: auth }), cfg);
  assert.equal(result.status, 429);
  assert.equal(blocked.calls.length, 1);
  assert.equal(blocked.calls[0].id, 'shared-quota-v1');
  const broken = mockLimiter({ fail: true });
  const denied = await worker.fetch(await request({ tokenValue: signed, idTokenValue: auth }), { ...cfg, RATE_LIMITER: broken.binding });
  assert.equal(denied.status, 429);
});
test('forwards only validated question, 429 falls back once, and responses never expose key/upstream details', async () => {
  await loadWorker();
  const signed = await token();
  const auth = await authToken();
  const cfg = env().value;
  const calls = [];
  const fetcher = appFetch(async (url, init) => {
    calls.push({ url, init });
    return calls.length === 1 ? new Response('private upstream error', { status: 429 }) : calls.length === 2 ? Response.json({ candidates: [{ content: { parts: [{ text: 'إجابة تعليمية.' }] } }] }) : new Response('secret upstream details', { status: 500 });
  });
  const original = global.fetch;
  global.fetch = fetcher;
  try {
    const response = await worker.fetch(await request({ tokenValue: signed, idTokenValue: auth, extraHeaders: { origin: 'https://not-allowed.example' } }), cfg);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { answer: 'إجابة تعليمية.' });
    assert.equal(calls.length, 2);
    assert.match(calls[0].url, /gemini-3\.8-flash:generateContent$/);
    assert.match(calls[1].url, /gemini-3\.5-flash-lite:generateContent$/);
    assert.equal(calls[0].init.headers['x-goog-api-key'], 'secret-test-only');
    const sent = JSON.parse(calls[0].init.body);
    assert.equal(sent.contents[0].parts[0].text, 'ما حد السرعة في الطريق السريع؟');
    assert.match(sent.systemInstruction.parts[0].text, /الملخص أدناه/u);
    assert.match(sent.systemInstruction.parts[0].text, /المادة 142/u);
    assert.equal(response.headers.get('access-control-allow-origin'), null);
    const upstreamError = await worker.fetch(await request({ tokenValue: signed, idTokenValue: auth }), { ...cfg, RATE_LIMITER: env().value.RATE_LIMITER });
    assert.equal(upstreamError.status, 502);
  } finally { global.fetch = original; }
});
test('CORS preflight is limited to configured origin; native POST still requires Firebase Auth and App Check', async () => {
  await loadWorker();
  const cfg = env({ ALLOWED_ORIGIN: 'https://app.example' }).value;
  const good = await worker.fetch(new Request('https://worker.example/ask', { method: 'OPTIONS', headers: { origin: 'https://app.example' } }), cfg);
  assert.equal(good.status, 204);
  assert.equal(good.headers.get('access-control-allow-origin'), 'https://app.example');
  const bad = await worker.fetch(new Request('https://worker.example/ask', { method: 'OPTIONS', headers: { origin: 'https://attacker.example' } }), cfg);
  assert.equal(bad.headers.get('access-control-allow-origin'), null);
  assert.equal((await worker.fetch(await request(), cfg)).status, 401);
});
test('Durable Object uses SQLite counters and Wrangler declares SQLite migration and exact configured app id', async () => {
  await loadWorker();
  const source = fs.readFileSync(path.join(root, 'worker/index.mjs'), 'utf8');
  assert.match(source, /CREATE TABLE IF NOT EXISTS quota/u);
  assert.match(source, /GLOBAL_PER_MINUTE = 20/u);
  assert.match(source, /GLOBAL_PER_DAY = 100/u);
  assert.match(source, /CLIENT_PER_MINUTE = 3/u);
  assert.match(source, /CLIENT_PER_DAY = 20/u);
  const config = fs.readFileSync(path.join(root, 'wrangler.jsonc'), 'utf8');
  assert.match(config, /new_sqlite_classes/u);
  assert.match(config, new RegExp(appId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.match(config, /"workers_dev": true/u);
  assert.match(config, /"FIREBASE_PROJECT_ID": "patente-b-arabic"/u);
  assert.doesNotMatch(config, /GEMINI_API_KEY|AIza/u);
});
test('Durable Object enforces per-client minute/day and global thresholds with persisted counter semantics', async () => {
  await loadWorker();
  const counts = new Map();
  let writes = 0;
  const sql = { exec(statement, ...args) {
    if (statement.startsWith('CREATE TABLE')) return { toArray: () => [] };
    if (statement.startsWith('DELETE FROM')) { writes++; return { toArray: () => [] }; }
    if (statement.startsWith('INSERT INTO quota')) {
      writes++;
      const key = `${args[0]}|${args[1]}`;
      counts.set(key, (counts.get(key) || 0) + 1);
      return { toArray: () => [] };
    }
    if (statement.startsWith('SELECT count')) return { toArray: () => [{ count: counts.get(`${args[0]}|${args[1]}`) || 0 }] };
    throw new Error('Unexpected SQL in fixture');
  } };
  const durable = new DOClass({ storage: { sql } });
  const client = 'a'.repeat(64);
  const check = async (at, id = client) => {
    const response = await durable.fetch(new Request('https://quota.internal/check', { method: 'POST', body: JSON.stringify({ client: id, at }) }));
    return (await response.json()).allowed;
  };
  for (let i = 0; i < 3; i++) assert.equal(await check(60_000), true);
  const beforeDenied = writes;
  assert.equal(await check(60_000), false, '4th request for one client in a minute is denied');
  assert.equal(writes, beforeDenied, 'per-client rejected request makes no SQL writes');
  assert.equal(await check(120_000), true, 'next minute has a fresh client-minute window');
  assert.equal(await check(120_000, 'b'.repeat(64)), true, 'another client has a separate client bucket');
  for (let i = 0; i < 20; i++) assert.equal(await check(300_000, `c${String(i).padStart(63, '0')}`), true);
  const globalBeforeDenied = writes;
  assert.equal(await check(300_000, 'd'.repeat(64)), false, '21st request in the global minute is denied');
  assert.equal(writes, globalBeforeDenied, 'global rejected request makes no SQL writes');
});
test('daily global quota is exactly 100; denied requests do not increment SQL writes', async () => {
  await loadWorker();
  const counts = new Map(); let writes = 0;
  const sql = { exec(statement, ...args) {
    if (statement.startsWith('CREATE TABLE')) return { toArray: () => [] };
    if (statement.startsWith('DELETE FROM')) { writes++; return { toArray: () => [] }; }
    if (statement.startsWith('INSERT INTO quota')) { writes++; const k = `${args[0]}|${args[1]}`; counts.set(k, (counts.get(k) || 0) + 1); return { toArray: () => [] }; }
    if (statement.startsWith('SELECT count')) return { toArray: () => [{ count: counts.get(`${args[0]}|${args[1]}`) || 0 }] };
    throw new Error('Unexpected SQL in fixture');
  } };
  const durable = new DOClass({ storage: { sql } });
  const check = async (id, at) => (await durable.fetch(new Request('https://quota.internal/check', { method: 'POST', body: JSON.stringify({ client: id, at }) }))).json();
  for (let i = 0; i < 100; i++) assert.equal((await check(i.toString(16).padStart(64, '0'), 86_400_000 + i * 60_000)).allowed, true);
  const before = writes;
  assert.equal((await check('f'.repeat(64), 86_400_000 + 100 * 60_000)).allowed, false);
  assert.equal(writes, before);
});
test('no debug token, key, token logging or error-detail response path is embedded', async () => {
  const source = fs.readFileSync(path.join(root, 'worker/index.mjs'), 'utf8');
  assert.doesNotMatch(source, /console\.(log|error)|debug.?token|AIza[0-9A-Za-z_-]{20,}/iu);
  assert.doesNotMatch(source, /response\.text\(\)|upstreamError|error\.message/iu);
  assert.match(source, /GEMINI_API_KEY/);
  assert.doesNotMatch(fs.readFileSync(path.join(root, 'wrangler.jsonc'), 'utf8'), /GEMINI_API_KEY|AIza/iu);
});

test('UTF-8 questions survive a request stream split across multi-byte characters', async () => {
  await loadWorker();
  const signed = await token();
  const auth = await authToken();
  const bytes = new TextEncoder().encode(JSON.stringify({ question: 'ما السرعة؟' }));
  const stream = new ReadableStream({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    }
  });
  const req = new Request('https://worker.example/ask', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'CF-Connecting-IP': '203.0.113.10', 'X-Firebase-AppCheck': signed, 'Authorization': `Bearer ${auth}` },
    body: stream, duplex: 'half'
  });
  let forwarded;
  const original = global.fetch;
  global.fetch = appFetch(async (_url, init) => {
    forwarded = JSON.parse(init.body).contents[0].parts[0].text;
    return Response.json({ candidates: [{ content: { parts: [{ text: 'إجابة' }] } }] });
  });
  try {
    assert.equal((await worker.fetch(req, env().value)).status, 200);
    assert.equal(forwarded, 'ما السرعة؟');
  } finally { global.fetch = original; }
});
