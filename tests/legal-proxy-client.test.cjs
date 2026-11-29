'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

let createLegalProxyClient, PINNED_PROXY_HOST, endpoint;
test.before(async () => {
  ({createLegalProxyClient, PINNED_PROXY_HOST} = await import('../src/legal-proxy-client.mjs'));
  endpoint = `https://${PINNED_PROXY_HOST}/ask`;
});

const validToken = 'header.payload.signature';
const pluginWith = token => ({getToken: async () => ({token})});
const proxyWith = answer => ({ask: async options => ({answer, options})});
const defaultOptions = overrides => ({
  endpoint,
  appCheckPlugin: pluginWith(validToken),
  getIdToken: async () => validToken,
  proxyPlugin: proxyWith('  إجابة آمنة  '),
  isAndroidNative: () => true,
  ...overrides
});

test('sends trimmed question with both short-lived tokens only through the Android native bridge', async () => {
  const calls = [];
  const client = createLegalProxyClient(defaultOptions({proxyPlugin: {ask: async data => { calls.push(data); return {answer: '  إجابة آمنة  '}; }}}));
  assert.equal(await client.askLegalProxy('  ما القاعدة؟  '), 'إجابة آمنة');
  assert.deepEqual(calls, [{endpoint, question: 'ما القاعدة؟', firebaseIdToken: validToken, appCheckToken: validToken}]);
});

test('rejects any endpoint outside the exact pinned HTTPS host and /ask path before obtaining tokens', async () => {
  for (const badEndpoint of [
    'http://legal-proxy.example/ask',
    'https://user:password@' + PINNED_PROXY_HOST + '/ask',
    'https://evil.example/ask',
    `https://${PINNED_PROXY_HOST}/other`,
    `https://${PINNED_PROXY_HOST}/ask?next=evil`,
    `https://${PINNED_PROXY_HOST}/ask#fragment`,
    'not a URL'
  ]) {
    let tokenCalls = 0, proxyCalls = 0;
    const client = createLegalProxyClient(defaultOptions({endpoint: badEndpoint, getIdToken: async () => { tokenCalls++; return validToken; }, proxyPlugin: {ask: async () => { proxyCalls++; return {answer: 'no'}; }}}));
    assert.match(await client.askLegalProxy('سؤال صالح'), /تعذر الحصول/u, badEndpoint);
    assert.deepEqual([tokenCalls, proxyCalls], [0, 0], badEndpoint);
  }
});

test('requires a valid Firebase ID token before requesting App Check or sending', async () => {
  for (const token of [null, '', 'private invalid token']) {
    let appCheckCalls = 0, proxyCalls = 0;
    const client = createLegalProxyClient(defaultOptions({
      getIdToken: async () => token,
      appCheckPlugin: {getToken: async () => { appCheckCalls++; return {token: validToken}; }},
      proxyPlugin: {ask: async () => { proxyCalls++; return {answer: 'no'}; }}
    }));
    assert.match(await client.askLegalProxy('سؤال صالح'), /تسجيل الدخول/u);
    assert.deepEqual([appCheckCalls, proxyCalls], [0, 0]);
  }
});

test('requires a valid App Check token and never sends an incomplete request', async () => {
  for (const token of [null, '', 'not a JWT']) {
    let proxyCalls = 0;
    const client = createLegalProxyClient(defaultOptions({
      appCheckPlugin: {getToken: async () => ({token})},
      proxyPlugin: {ask: async () => { proxyCalls++; return {answer: 'no'}; }}
    }));
    assert.match(await client.askLegalProxy('سؤال صالح'), /تعذر الحصول/u);
    assert.equal(proxyCalls, 0);
  }
});

test('web and non-Android platforms fail closed before token retrieval or proxy invocation', async () => {
  let authCalls = 0, appCheckCalls = 0, proxyCalls = 0;
  const client = createLegalProxyClient(defaultOptions({
    isAndroidNative: () => false,
    getIdToken: async () => { authCalls++; return validToken; },
    appCheckPlugin: {getToken: async () => { appCheckCalls++; return {token: validToken}; }},
    proxyPlugin: {ask: async () => { proxyCalls++; return {answer: 'no'}; }}
  }));
  assert.match(await client.askLegalProxy('سؤال صالح'), /Android/u);
  assert.deepEqual([authCalls, appCheckCalls, proxyCalls], [0, 0, 0]);
});

test('rejects empty, non-string, and over-200-code-point questions before token retrieval', async () => {
  let tokenCalls = 0;
  const client = createLegalProxyClient(defaultOptions({getIdToken: async () => { tokenCalls++; return validToken; }}));
  for (const question of ['', '  ', 'x'.repeat(201), '💡'.repeat(201), null, 123]) {
    assert.match(await client.askLegalProxy(question), /سؤالًا صالحًا/u);
  }
  assert.equal(tokenCalls, 0);
});

test('network and native bridge errors hide token details and never retry through a direct model', async () => {
  let calls = 0;
  const client = createLegalProxyClient(defaultOptions({proxyPlugin: {ask: async () => { calls++; throw new Error(`secret ${validToken}`); }}}));
  const result = await client.askLegalProxy('سؤال صالح');
  assert.match(result, /تعذر الحصول/u);
  assert.doesNotMatch(result, new RegExp(validToken));
  assert.equal(calls, 1);
});
