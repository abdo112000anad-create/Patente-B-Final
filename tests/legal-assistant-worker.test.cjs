'use strict';
const {test, before} = require('node:test');
const assert = require('node:assert/strict');
const {webcrypto} = require('node:crypto');

let createLegalAssistantWorker;
let verifyFirebaseIdToken;
before(async () => {
  ({createLegalAssistantWorker, verifyFirebaseIdToken} = await import('../worker/src/index.mjs'));
});
const ALLOWED_ORIGIN = 'https://app.example.test';
const BASE_HEADERS = {
  Origin: ALLOWED_ORIGIN,
  'Content-Type': 'application/json',
  Authorization: 'Bearer test.firebase.id-token'
};
const VALID_BODY = {
  messages: [
    {role: 'system', content: 'التزم بالتعليمات التعليمية.'},
    {role: 'user', content: 'اشرح المادة 145.'}
  ]
};

function makeWorker({verifyToken = async () => ({uid: 'user-123'}), fetchImpl = async () => { throw new Error('unexpected fetch'); }, providerTimeoutMs} = {}) {
  return createLegalAssistantWorker({verifyToken, fetchImpl, providerTimeoutMs});
}

function makeRequest({method = 'POST', headers = BASE_HEADERS, body = VALID_BODY, path = '/v1/legal-assistant'} = {}) {
  const init = {method, headers};
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS' && body !== null) {
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
  }
  return new Request(`https://patente-b-test.workers.dev${path}`, init);
}

const ENV = {FIREBASE_PROJECT_ID: 'patente-b-arabic', ALLOWED_ORIGINS: ALLOWED_ORIGIN};

async function responseData(response) {
  return response.json();
}

test('Firebase ID-token verifier checks RS256 signature, audience, issuer and expiry', async () => {
  const now = Date.now();
  const pair = await webcrypto.subtle.generateKey({
    name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048,
    publicExponent: Uint8Array.of(1, 0, 1), hash: 'SHA-256'
  }, true, ['sign', 'verify']);
  const jwk = await webcrypto.subtle.exportKey('jwk', pair.publicKey);
  jwk.kid = 'test-key-1';
  jwk.alg = 'RS256';
  jwk.use = 'sig';
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const header = encode({alg: 'RS256', kid: jwk.kid, typ: 'JWT'});
  const claims = encode({
    iss: 'https://securetoken.google.com/patente-b-arabic',
    aud: 'patente-b-arabic', sub: 'firebase-user-42',
    iat: Math.floor(now / 1_000), exp: Math.floor(now / 1_000) + 600
  });
  const data = `${header}.${claims}`;
  const signature = Buffer.from(await webcrypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(data))).toString('base64url');
  const token = `${data}.${signature}`;
  let jwksRequests = 0;
  const fetchImpl = async url => {
    jwksRequests++;
    assert.match(String(url), /securetoken@system\.gserviceaccount\.com/u);
    return new Response(JSON.stringify({keys: [jwk]}), {headers: {'content-type': 'application/json'}});
  };

  const identity = await verifyFirebaseIdToken(token, {projectId: 'patente-b-arabic', fetchImpl, now});
  assert.equal(identity.uid, 'firebase-user-42');
  assert.equal(jwksRequests, 1);
  assert.equal(await verifyFirebaseIdToken(`${data}.AAAA`, {projectId: 'patente-b-arabic', fetchImpl, now}), null);
  const expiredClaims = encode({...JSON.parse(Buffer.from(claims, 'base64url').toString()), exp: Math.floor(now / 1_000) - 1});
  const expiredData = `${header}.${expiredClaims}`;
  const expiredSignature = Buffer.from(await webcrypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(expiredData))).toString('base64url');
  assert.equal(await verifyFirebaseIdToken(`${expiredData}.${expiredSignature}`, {projectId: 'patente-b-arabic', fetchImpl, now}), null);
  assert.equal(await verifyFirebaseIdToken(token, {projectId: 'other-project', fetchImpl, now}), null);
});

test('CORS allows only configured origins and handles preflight without invoking providers', async () => {
  let providerCalls = 0;
  const worker = makeWorker();
  const allowed = await worker.fetch(makeRequest({method: 'OPTIONS', body: null, headers: {Origin: ALLOWED_ORIGIN, 'Access-Control-Request-Method': 'POST'}}), ENV);
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get('access-control-allow-origin'), ALLOWED_ORIGIN);
  assert.match(allowed.headers.get('access-control-allow-headers'), /Authorization/u);

  const denied = await worker.fetch(makeRequest({method: 'OPTIONS', body: null, headers: {Origin: 'https://attacker.example'}}), ENV);
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get('access-control-allow-origin'), null);

  const wrongOrigin = await worker.fetch(makeRequest({headers: {...BASE_HEADERS, Origin: 'https://attacker.example'}}), {
    ...ENV, GROQ_API_KEY: 'mock-key', AI: {run: async () => { providerCalls++; return {response: 'no'}; }}
  });
  assert.equal(wrongOrigin.status, 403);
  assert.equal(providerCalls, 0);
});

test('authentication, methods, content type, message shape and size are rejected before providers', async () => {
  let providerCalls = 0;
  const worker = makeWorker({verifyToken: async token => token === 'test.firebase.id-token' ? ({uid: 'user-123'}) : null});
  const env = {...ENV, GROQ_API_KEY: 'mock-key', AI: {run: async () => { providerCalls++; return {response: 'unexpected'}; }}};

  const noAuth = await worker.fetch(makeRequest({headers: {Origin: ALLOWED_ORIGIN, 'Content-Type': 'application/json'}}), env);
  assert.equal(noAuth.status, 401);
  assert.equal((await responseData(noAuth)).error, 'unauthorized');

  const wrongMethod = await worker.fetch(makeRequest({method: 'GET', body: null}), env);
  assert.equal(wrongMethod.status, 405);

  const wrongContentType = await worker.fetch(makeRequest({headers: {...BASE_HEADERS, 'Content-Type': 'text/plain'}}), env);
  assert.equal(wrongContentType.status, 400);

  const malformed = await worker.fetch(makeRequest({body: '{not-json'}), env);
  assert.equal(malformed.status, 400);

  const extraAttachment = await worker.fetch(makeRequest({body: {...VALID_BODY, attachments: [{name: 'private.pdf'}]}}), env);
  assert.equal(extraAttachment.status, 400);

  const oversized = await worker.fetch(makeRequest({headers: {...BASE_HEADERS, 'Content-Length': String(128 * 1024 + 1)}}), env);
  assert.equal(oversized.status, 413);
  assert.equal(providerCalls, 0);
});

test('valid authenticated requests call Groq first and do not call Workers AI after success', async () => {
  const calls = [];
  const worker = makeWorker({fetchImpl: async (url, init) => {
    calls.push({url: String(url), init});
    return new Response(JSON.stringify({choices: [{message: {content: 'إجابة Groq تجريبية.'}}]}), {
      headers: {'content-type': 'application/json; charset=utf-8'}
    });
  }});
  let aiCalls = 0;
  const response = await worker.fetch(makeRequest(), {
    ...ENV,
    GROQ_API_KEY: 'test-groq-secret',
    AI: {run: async () => { aiCalls++; return {response: 'unexpected'}; }}
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await responseData(response), {answer: 'إجابة Groq تجريبية.', provider: 'Groq API'});
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.groq.com/openai/v1/chat/completions');
  assert.equal(calls[0].init.headers.authorization, 'Bearer test-groq-secret');
  assert.equal(JSON.parse(calls[0].init.body).model, 'llama-3.3-70b-versatile');
  assert.equal(aiCalls, 0);
});

test('Workers AI is attempted only after Groq failure and returns a bounded provider label', async () => {
  const order = [];
  const worker = makeWorker({fetchImpl: async () => { order.push('groq'); throw new Error('private Groq endpoint/token detail'); }});
  const response = await worker.fetch(makeRequest(), {
    ...ENV,
    GROQ_API_KEY: 'test-groq-secret',
    AI: {run: async (model, options) => {
      order.push('cloudflare');
      assert.equal(model, '@cf/zai-org/glm-4.7-flash');
      assert.equal(options.stream, false);
      return {response: 'إجابة Cloudflare تجريبية.'};
    }}
  });
  assert.equal(response.status, 200);
  assert.deepEqual(order, ['groq', 'cloudflare']);
  assert.deepEqual(await responseData(response), {answer: 'إجابة Cloudflare تجريبية.', provider: 'Cloudflare Workers AI'});
});

test('a stalled Groq request times out, is aborted and then Workers AI is attempted', async () => {
  let groqAborted = false;
  const order = [];
  const worker = makeWorker({providerTimeoutMs: 20, fetchImpl: (_url, init) => new Promise((_resolve, reject) => {
    order.push('groq');
    init.signal.addEventListener('abort', () => { groqAborted = true; reject(new Error('aborted')); }, {once: true});
  })});
  const response = await worker.fetch(makeRequest(), {
    ...ENV,
    GROQ_API_KEY: 'test-groq-secret',
    AI: {run: async () => { order.push('cloudflare'); return {response: 'إجابة اختبارية'}; }}
  });
  assert.equal(response.status, 200);
  assert.equal((await responseData(response)).provider, 'Cloudflare Workers AI');
  assert.deepEqual(order, ['groq', 'cloudflare']);
  assert.equal(groqAborted, true);
});

test('provider errors are suppressed and both failures return a generic 503', async () => {
  const worker = makeWorker({fetchImpl: async () => { throw new Error('private-groq-secret-detail'); }});
  const response = await worker.fetch(makeRequest(), {
    ...ENV,
    GROQ_API_KEY: 'test-groq-secret',
    AI: {run: async () => { throw new Error('private-cloudflare-account-detail'); }}
  });
  assert.equal(response.status, 503);
  const text = await response.text();
  assert.equal(text, '{"error":"providers_unavailable"}');
  assert.doesNotMatch(text, /private-groq-secret-detail|private-cloudflare-account-detail|test-groq-secret/u);
});

test('provider responses must be bounded non-empty JSON strings', async () => {
  const cases = [
    {response: new Response(JSON.stringify({choices: [{message: {content: ' '}}]}), {headers: {'content-type': 'application/json'}}), expected: 503},
    {response: new Response('not-json', {headers: {'content-type': 'application/json'}}), expected: 503},
    {response: new Response('not-json', {status: 502, headers: {'content-type': 'text/plain'}}), expected: 503}
  ];
  for (const item of cases) {
    const worker = makeWorker({fetchImpl: async () => item.response});
    const response = await worker.fetch(makeRequest(), {...ENV, GROQ_API_KEY: 'mock-key'});
    assert.equal(response.status, item.expected);
  }
});
