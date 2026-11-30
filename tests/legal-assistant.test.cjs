'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function mockTextResponse(text = 'Risposta didattica non verificata.') {
  return new Response(text, {status: 200, headers: {'content-type': 'text/plain; charset=utf-8'}});
}

test('uses cited local answers first and makes no network request for covered questions', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  let fetchCalls = 0;
  const service = createLegalAssistantService({fetchImpl: async () => { fetchCalls++; return mockTextResponse(); }});
  assert.equal(await service.initLegalAssistant(), true);
  const result = await service.askLegalAssistant('A chi bisogna dare la precedenza agli incroci?');
  assert.equal(result.kind, 'answer');
  assert.equal(result.recordId, 2);
  assert.equal(result.sources[0].reference, 'Art. 145, comma 2');
  assert.equal(fetchCalls, 0);
});

test('explicit local mode never sends an unmatched question even if a caller passes cloud consent', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  let fetchCalls = 0;
  const service = createLegalAssistantService({fetchImpl: async () => { fetchCalls++; return mockTextResponse(); }});
  const result = await service.askLegalAssistant('Domanda didattica non coperta?', {mode: 'local', allowCloud: true});
  assert.equal(result.kind, 'not-found');
  assert.match(result.answer, /لن أخمّن|non indovino/u);
  assert.equal(fetchCalls, 0);
});

test('explicit cloud mode requires consent and calls Pollinations even when a local answer exists', async () => {
  const {createLegalAssistantService, POLLINATIONS_ENDPOINT} = await import('../src/legal-assistant.mjs');
  const calls = [];
  const service = createLegalAssistantService({fetchImpl: async (url, init) => {
    calls.push({url, init});
    return mockTextResponse();
  }});
  const coveredQuestion = 'A chi bisogna dare la precedenza agli incroci?';
  const denied = await service.askLegalAssistant(coveredQuestion, {mode: 'cloud'});
  assert.equal(denied.kind, 'consent-required');
  assert.equal(calls.length, 0);

  const allowed = await service.askLegalAssistant(coveredQuestion, {mode: 'cloud', allowCloud: true});
  assert.equal(allowed.kind, 'ai');
  assert.equal(allowed.verified, false);
  assert.equal(allowed.sources.length, 0);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.startsWith(POLLINATIONS_ENDPOINT));
  assert.match(decodeURIComponent(calls[0].url.slice(POLLINATIONS_ENDPOINT.length)), /precedenza agli incroci/u);
  assert.equal(calls[0].init.credentials, 'omit');
});

test('requires per-question consent before sending an unmatched question to Pollinations', async () => {
  const {createLegalAssistantService, POLLINATIONS_ENDPOINT} = await import('../src/legal-assistant.mjs');
  const calls = [];
  const service = createLegalAssistantService({fetchImpl: async (url, init) => { calls.push({url, init}); return mockTextResponse(); }});
  const question = 'Domanda didattica non coperta?';
  const denied = await service.askLegalAssistant(question);
  assert.equal(denied.kind, 'consent-required');
  assert.match(denied.answer, /non è stata inviata|لم يُرسل السؤال/u);
  assert.equal(calls.length, 0);
  const allowed = await service.askLegalAssistant(question, {allowCloud: true});
  assert.equal(allowed.kind, 'ai');
  assert.equal(allowed.verified, false);
  assert.equal(allowed.provider, 'Pollinations Free API Classic');
  assert.equal(allowed.answer, 'Risposta didattica non verificata.');
  assert.equal(calls.length, 1);
  assert.ok(calls[0].url.startsWith(POLLINATIONS_ENDPOINT));
  assert.match(decodeURIComponent(calls[0].url.slice(POLLINATIONS_ENDPOINT.length)), /Domanda didattica non coperta\?/u);
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.credentials, 'omit');
  assert.equal(calls[0].init.referrerPolicy, 'no-referrer');
  assert.equal(calls[0].init.headers, undefined);
});

test('rejects empty and overlong questions before any cloud request, including Unicode code points', async () => {
  const {createLegalAssistantService, MAX_QUESTION_LENGTH} = await import('../src/legal-assistant.mjs');
  let calls = 0;
  const service = createLegalAssistantService({fetchImpl: async () => { calls++; return mockTextResponse(); }});
  assert.equal(MAX_QUESTION_LENGTH, 200);
  assert.equal((await service.askLegalAssistant('x'.repeat(201), {allowCloud: true})).kind, 'invalid');
  assert.equal((await service.askLegalAssistant('💡'.repeat(201), {allowCloud: true})).kind, 'invalid');
  assert.equal((await service.askLegalAssistant('   ', {allowCloud: true})).kind, 'invalid');
  assert.equal(calls, 0);
});

test('cloud failures return a safe message and never disclose transport errors', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  const service = createLegalAssistantService({fetchImpl: async () => { throw new Error('secret internal network detail'); }});
  const result = await service.askLegalAssistant('Domanda non coperta?', {allowCloud: true});
  assert.equal(result.kind, 'unavailable');
  assert.doesNotMatch(result.answer, /secret internal network detail/u);
  assert.equal(service.getLastFailure(), 'network-or-timeout');
});

test('enforces a hard cloud timeout even if fetch ignores abort or AbortController is unavailable', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  let signal;
  const service = createLegalAssistantService({
    fetchImpl: (_url, init) => { signal = init.signal; return new Promise(() => {}); },
    timeoutMs: 20
  });
  const result = await service.askLegalAssistant('Domanda non coperta?', {allowCloud: true});
  assert.equal(result.kind, 'unavailable');
  assert.equal(signal?.aborted, true);
  assert.equal(service.getLastFailure(), 'network-or-timeout');

  const withoutAbortController = createLegalAssistantService({
    fetchImpl: () => new Promise(() => {}),
    timeoutMs: 20,
    AbortControllerImpl: null
  });
  const fallbackResult = await withoutAbortController.askLegalAssistant('Domanda non coperta?', {allowCloud: true});
  assert.equal(fallbackResult.kind, 'unavailable');
  assert.equal(withoutAbortController.getLastFailure(), 'network-or-timeout');
});

test('rejects unsuccessful HTTP, unexpected content type, empty replies, and oversized replies', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  const cases = [
    {response: new Response('busy', {status: 503, headers: {'content-type': 'text/plain'}}), failure: 'http-or-content-type'},
    {response: new Response('{"answer":"no"}', {headers: {'content-type': 'application/json'}}), failure: 'http-or-content-type'},
    {response: new Response('', {headers: {'content-type': 'text/plain'}}), failure: 'empty-or-large-response'},
    {response: new Response('x'.repeat(12_001), {headers: {'content-type': 'text/plain'}}), failure: 'empty-or-large-response'}
  ];
  for (const item of cases) {
    const service = createLegalAssistantService({fetchImpl: async () => item.response});
    const result = await service.askLegalAssistant('Domanda non coperta?', {allowCloud: true});
    assert.equal(result.kind, 'unavailable');
    assert.equal(service.getLastFailure(), item.failure);
    assert.doesNotMatch(result.answer, /busy|answer|x{50}/u);
  }
});

test('cancels a pending cloud request when its caller aborts', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  const caller = new AbortController();
  let requestSignal;
  const service = createLegalAssistantService({
    fetchImpl: (_url, init) => new Promise((_, reject) => {
      requestSignal = init.signal;
      init.signal.addEventListener('abort', () => reject(new Error('aborted')), {once: true});
    }),
    timeoutMs: 1_000
  });
  const pending = service.askLegalAssistant('Domanda non coperta?', {allowCloud: true, signal: caller.signal});
  await new Promise(resolve => setImmediate(resolve));
  caller.abort();
  const result = await pending;
  assert.equal(result.kind, 'cancelled');
  assert.equal(requestSignal.aborted, true);
  assert.equal(service.getLastFailure(), null);
});

test('active assistant source contains no legacy proxy path or server credential', () => {
  const assistant = read('src/legal-assistant.mjs');
  const app = read('src/app.js');
  assert.match(assistant, /https:\/\/text\.pollinations\.ai\//u);
  assert.doesNotMatch(`${assistant}\n${app}`, /createLegalProxyClient|NativeLegalAssistantProxy|configureLegalAssistantProxy|Authorization:\s*Bearer/u);
});

test('the chat UI is dark, Android-only, mode-based, bounded, and does not store chat history', () => {
  const html = read('index.html');
  const css = read('src/legal-assistant.css');
  const ui = read('src/legal-assistant-ui.mjs');
  assert.match(html, /id="legalAssistantFab"[^>]*hidden/u);
  assert.match(html, /id="legalAssistantDialog"[^>]*aria-labelledby="legalAssistantTitle"/u);
  assert.match(html, /id="legalAssistantTitle"[^>]*>[\s\S]*?المساعد القانوني/u);
  assert.match(html, /id="legalAssistantHistory"[^>]*role="log"/u);
  assert.match(html, /id="legalAssistantLocalMode" type="radio"[^>]*checked/u);
  assert.match(html, /id="legalAssistantCloudConsent" type="radio"/u);
  assert.match(html, /id="legalAssistantInput"[^>]*maxlength="200"/u);
  assert.match(ui, /history\.setAttribute\('aria-busy', 'false'\)/u);
  assert.match(ui, /scrollToLatest\(\)/u);
  assert.doesNotMatch(ui, /setTimeoutImpl\(resolve,\s*2000\)/u);
  assert.match(ui, /content\.textContent = safeAnswer/u);
  assert.match(ui, /result\?\.kind === 'ai'/u);
  assert.match(ui, /setVisible\(visible\)/u);
  assert.match(css, /background:\s*#1e293b/u);
  assert.match(css, /legal-assistant-mode-switch/u);
  assert.match(css, /#10b981/u);
  assert.doesNotMatch(ui, /localStorage|sessionStorage/u);
});
