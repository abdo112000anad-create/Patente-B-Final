'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const endpoint = 'https://patente-b-legal-assistant-proxy.abdo112000anad.workers.dev/ask';
const jwt = 'header.payload.signature';
const appCheckPlugin = {getToken: async () => ({token: jwt})};

function serviceOptions(overrides = {}) {
  return {
    endpoint,
    appCheckPlugin,
    proxyPlugin: {ask: async () => ({answer: 'إجابة تعليمية آمنة.'})},
    getIdToken: async () => jwt,
    isAndroidNative: () => true,
    ...overrides
  };
}

test('uses only the pinned native proxy and passes Firebase Auth plus App Check tokens', async () => {
  const {createProxyLegalAssistantService, LEGAL_ASSISTANT_MODEL, LEGAL_ASSISTANT_FALLBACK_MODEL, GROQ_FALLBACK_ENABLED} = await import('../src/legal-proxy-assistant.mjs');
  const calls = [];
  const service = createProxyLegalAssistantService(serviceOptions({proxyPlugin: {ask: async data => { calls.push(data); return {answer: 'إجابة تعليمية آمنة.'}; }}}));

  assert.equal(LEGAL_ASSISTANT_MODEL, 'gemini-3.8-flash');
  assert.equal(LEGAL_ASSISTANT_FALLBACK_MODEL, 'gemini-3.5-flash-lite');
  assert.equal(GROQ_FALLBACK_ENABLED, false);
  assert.equal(await service.initLegalAssistant(), true);
  assert.equal(await service.askLegalAssistant('  Qual è il limite generale?  '), 'إجابة تعليمية آمنة.');
  assert.deepEqual(calls, [{endpoint, question: 'Qual è il limite generale?', firebaseIdToken: jwt, appCheckToken: jwt}]);
  assert.equal(service.getLastFailure(), null);
});

test('missing endpoint fails closed before requesting tokens or sending the question', async () => {
  const {createProxyLegalAssistantService} = await import('../src/legal-proxy-assistant.mjs');
  let tokenCalls = 0, appCheckCalls = 0, proxyCalls = 0;
  const service = createProxyLegalAssistantService(serviceOptions({
    endpoint: '',
    getIdToken: async () => { tokenCalls++; return jwt; },
    appCheckPlugin: {getToken: async () => { appCheckCalls++; return {token: jwt}; }},
    proxyPlugin: {ask: async () => { proxyCalls++; return {answer: 'no'}; }}
  }));
  assert.equal(await service.initLegalAssistant(), false);
  assert.match(await service.askLegalAssistant('سؤال صالح'), /غير مهيأ|لم يُرسل/u);
  assert.deepEqual([tokenCalls, appCheckCalls, proxyCalls], [0, 0, 0]);
});

test('sign-in is required; invalid or missing Firebase ID tokens never reach App Check or the proxy', async () => {
  const {createProxyLegalAssistantService} = await import('../src/legal-proxy-assistant.mjs');
  for (const idToken of [null, '', 'not-a-jwt']) {
    let appCheckCalls = 0, proxyCalls = 0;
    const service = createProxyLegalAssistantService(serviceOptions({
      getIdToken: async () => idToken,
      appCheckPlugin: {getToken: async () => { appCheckCalls++; return {token: jwt}; }},
      proxyPlugin: {ask: async () => { proxyCalls++; return {answer: 'no'}; }}
    }));
    assert.match(await service.askLegalAssistant('سؤال صالح'), /تسجيل الدخول/u);
    assert.deepEqual([appCheckCalls, proxyCalls], [0, 0]);
  }
});

test('web, iOS, unconfigured native plugins and App Check failures do not send questions', async () => {
  const {createProxyLegalAssistantService} = await import('../src/legal-proxy-assistant.mjs');
  let proxyCalls = 0;
  const blockedProxy = {ask: async () => { proxyCalls++; return {answer: 'no'}; }};
  const web = createProxyLegalAssistantService(serviceOptions({isAndroidNative: () => false, proxyPlugin: blockedProxy}));
  assert.equal(await web.initLegalAssistant(), false);
  assert.match(await web.askLegalAssistant('سؤال صالح'), /غير مهيأ|لم يُرسل/u);

  const noAppCheck = createProxyLegalAssistantService(serviceOptions({appCheckPlugin: null, proxyPlugin: blockedProxy}));
  assert.equal(await noAppCheck.initLegalAssistant(), false);
  assert.match(await noAppCheck.askLegalAssistant('سؤال صالح'), /غير مهيأ|لم يُرسل/u);
  assert.equal(proxyCalls, 0);
});

test('questions are limited to 200 Unicode code points and invalid input never reaches a provider', async () => {
  const {createProxyLegalAssistantService, MAX_QUESTION_LENGTH} = await import('../src/legal-proxy-assistant.mjs');
  const calls = [];
  const service = createProxyLegalAssistantService(serviceOptions({proxyPlugin: {ask: async data => { calls.push(data); return {answer: 'ok'}; }}}));
  assert.equal(MAX_QUESTION_LENGTH, 200);
  assert.match(await service.askLegalAssistant('x'.repeat(201)), /200/u);
  assert.match(await service.askLegalAssistant('💡'.repeat(201)), /200/u);
  assert.match(await service.askLegalAssistant('   '), /اكتب|Scrivi/u);
  assert.equal(calls.length, 0);
  assert.equal(await service.askLegalAssistant('💡'.repeat(200)), 'ok');
  assert.equal(calls.length, 1);
});

test('native transport failures return a safe message without retry or direct-model fallback', async () => {
  const {createProxyLegalAssistantService} = await import('../src/legal-proxy-assistant.mjs');
  let calls = 0;
  const service = createProxyLegalAssistantService(serviceOptions({proxyPlugin: {ask: async () => { calls++; throw new Error(`private TLS details ${jwt}`); }}}));
  const answer = await service.askLegalAssistant('Domanda breve');
  assert.match(answer, /تعذر الحصول/u);
  assert.doesNotMatch(answer, /private TLS details|header\.payload\.signature/u);
  assert.equal(calls, 1);
});

test('client source contains no Firebase AI Logic or Gemini HTTP request path', async () => {
  const fs = require('node:fs');
  const assistant = fs.readFileSync(require.resolve('../src/legal-assistant.mjs'), 'utf8');
  const client = fs.readFileSync(require.resolve('../src/legal-proxy-client.mjs'), 'utf8');
  assert.doesNotMatch(`${assistant}\n${client}`, /GoogleAIBackend|getGenerativeModel|generativelanguage\.googleapis\.com|firebasevertexai\.googleapis\.com|fetchImpl/u);
});

test('the chat UI is dark, home-only, bilingual, bounded, and does not store chat history', () => {
  const fs = require('node:fs');
  const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');
  const css = fs.readFileSync(require.resolve('../src/legal-assistant.css'), 'utf8');
  const ui = fs.readFileSync(require.resolve('../src/legal-assistant-ui.mjs'), 'utf8');
  assert.match(html, /id="legalAssistantFab"[^>]*hidden/u);
  assert.match(html, /id="legalAssistantDialog"[^>]*aria-labelledby="legalAssistantTitle"/u);
  assert.match(html, /id="legalAssistantTitle"[^>]*>[\s\S]*?المساعد القانوني/u);
  assert.match(html, /id="legalAssistantHistory"[^>]*role="log"/u);
  assert.match(html, /id="legalAssistantInput"[^>]*maxlength="200"/u);
  assert.match(ui, /setTimeoutImpl\(resolve, 2000\)/u);
  assert.match(ui, /content\.textContent = safeAnswer/u);
  assert.match(ui, /setHomeVisible\(visible\)/u);
  assert.match(css, /background:\s*#1e293b/u);
  assert.match(css, /#10b981/u);
  assert.doesNotMatch(ui, /localStorage|sessionStorage/u);
});
