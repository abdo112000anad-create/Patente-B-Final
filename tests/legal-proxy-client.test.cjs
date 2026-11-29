'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

let createLegalProxyClient;
test.before(async () => {
  ({createLegalProxyClient} = await import('../src/legal-proxy-client.mjs'));
});

const validToken = 'header.payload.signature';
const endpoint = 'https://legal-proxy.example/ask';
const pluginWith = token => ({getToken: async () => ({token})});
const response = (status, body) => ({
  ok: status >= 200 && status < 300,
  json: async () => body
});

test('sends one POST containing only the trimmed question and App Check header; returns string answer', async () => {
  const calls = [];
  const client = createLegalProxyClient({
    endpoint,
    appCheckPlugin: pluginWith(validToken),
    fetchImpl: async (...args) => { calls.push(args); return response(200, {answer: '  إجابة آمنة  ', ignored: 'discard'}); }
  });
  assert.equal(await client.askLegalProxy('  ما القاعدة؟  '), 'إجابة آمنة');
  assert.equal(calls.length, 1);
  const [url, init] = calls[0];
  assert.equal(url, endpoint);
  assert.equal(init.method, 'POST');
  assert.equal(init.redirect, 'error');
  assert.equal(init.credentials, 'omit');
  assert.equal(init.referrerPolicy, 'no-referrer');
  assert.equal(init.cache, 'no-store');
  assert.equal(init.headers['Content-Type'], 'application/json');
  assert.equal(init.headers['X-Firebase-AppCheck'], validToken);
  assert.deepEqual(JSON.parse(init.body), {question: 'ما القاعدة؟'});
  assert.equal(Object.keys(JSON.parse(init.body)).length, 1);
});

test('native App Check absent fails closed without making a request', async () => {
  let calls = 0;
  const client = createLegalProxyClient({endpoint, appCheckPlugin: null, fetchImpl: async () => { calls++; }});
  assert.match(await client.askLegalProxy('سؤال صالح'), /تعذر الحصول على إجابة آمنة/u);
  assert.equal(calls, 0);
});

test('invalid App Check token fails closed and is never sent or exposed', async () => {
  const secret = 'not-a-valid-token-secret';
  let calls = 0;
  const client = createLegalProxyClient({endpoint, appCheckPlugin: pluginWith(secret), fetchImpl: async () => { calls++; }});
  const result = await client.askLegalProxy('سؤال صالح');
  assert.match(result, /تعذر الحصول/u);
  assert.doesNotMatch(result, new RegExp(secret));
  assert.equal(calls, 0);
});

test('rejects non-HTTPS endpoints, credentials, fragments, and malformed URLs', async () => {
  for (const badEndpoint of [
    'http://legal-proxy.example/ask',
    'https://user:password@legal-proxy.example/ask',
    'https://legal-proxy.example/ask#fragment',
    'not a URL'
  ]) {
    let calls = 0;
    const client = createLegalProxyClient({endpoint: badEndpoint, appCheckPlugin: pluginWith(validToken), fetchImpl: async () => { calls++; }});
    assert.match(await client.askLegalProxy('سؤال صالح'), /تعذر الحصول/u);
    assert.equal(calls, 0, badEndpoint);
  }
});

test('rejects empty, non-string, and over-200-character questions before App Check or network', async () => {
  let tokenCalls = 0;
  let fetchCalls = 0;
  const client = createLegalProxyClient({endpoint, appCheckPlugin: {getToken: async () => { tokenCalls++; return {token: validToken}; }}, fetchImpl: async () => { fetchCalls++; }});
  for (const question of ['', '  ', 'x'.repeat(201), null, 123]) {
    assert.match(await client.askLegalProxy(question), /سؤالًا صالحًا/u);
  }
  assert.equal(tokenCalls, 0);
  assert.equal(fetchCalls, 0);
});

test('HTTP 429 and 500 return safe Arabic failure without retry or fallback', async () => {
  for (const status of [429, 500]) {
    let calls = 0;
    const client = createLegalProxyClient({endpoint, appCheckPlugin: pluginWith(validToken), fetchImpl: async () => { calls++; return response(status, {error: 'private details'}); }});
    const result = await client.askLegalProxy('سؤال صالح');
    assert.match(result, /تعذر الحصول على إجابة آمنة/u);
    assert.equal(calls, 1);
  }
});

test('malformed JSON and non-string answers fail safely', async () => {
  for (const badResponse of [
    {ok: true, json: async () => { throw new Error('body contains secret'); }},
    response(200, {answer: {text: 'not a string'}}),
    response(200, {answer: '   '})
  ]) {
    let calls = 0;
    const client = createLegalProxyClient({endpoint, appCheckPlugin: pluginWith(validToken), fetchImpl: async () => { calls++; return badResponse; }});
    const result = await client.askLegalProxy('سؤال صالح');
    assert.match(result, /تعذر الحصول/u);
    assert.equal(calls, 1);
    assert.doesNotMatch(result, /secret|private details/u);
  }
});

test('network and token-provider errors do not leak details, retry, or invoke any direct fallback', async () => {
  let networkCalls = 0;
  const networkClient = createLegalProxyClient({endpoint, appCheckPlugin: pluginWith(validToken), fetchImpl: async () => { networkCalls++; throw new Error(`secret ${validToken}`); }});
  const networkResult = await networkClient.askLegalProxy('سؤال صالح');
  assert.match(networkResult, /تعذر الحصول/u);
  assert.doesNotMatch(networkResult, new RegExp(validToken));
  assert.equal(networkCalls, 1);

  let fallbackCalls = 0;
  const tokenClient = createLegalProxyClient({endpoint, appCheckPlugin: {getToken: async () => { throw new Error(`secret ${validToken}`); }}, fetchImpl: async () => { fallbackCalls++; }});
  const tokenResult = await tokenClient.askLegalProxy('سؤال صالح');
  assert.match(tokenResult, /تعذر الحصول/u);
  assert.doesNotMatch(tokenResult, new RegExp(validToken));
  assert.equal(fallbackCalls, 0);
});
