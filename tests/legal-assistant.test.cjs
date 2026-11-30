'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

function apiResponse(content = 'Risposta didattica dettagliata.', {status = 200, contentType = 'application/json; charset=utf-8'} = {}) {
  return new Response(JSON.stringify({choices: [{message: {content}}]}), {status, headers: {'content-type': contentType}});
}

const lessonContext = {
  titleAr: 'الأولوية عند التقاطعات',
  titleIt: 'La precedenza agli incroci',
  summaryAr: 'تُفهم الأولوية وفق الإشارات والقاعدة المسترجعة.',
  bodyAr: 'ينبغي فحص الإشارات ثم تطبيق القاعدة الواردة في النص الرسمي.',
  exampleAr: 'مثال: مركبتان تصلان إلى تقاطع غير منظم.',
  pitfallAr: 'لا تفترض قاعدة عامة قبل قراءة الإشارات.',
  keyPoints: [{it: 'precedenza', ar: 'الأولوية'}],
  commonMistakes: [{it: 'Ignorare la segnaletica', ar: 'تجاهل الإشارات'}],
  quickChecks: [{qIt: 'La segnaletica può modificare la precedenza.', a: 'VERO', explainAr: 'قد تحدد الإشارة أولوية مختلفة.'}],
  sources: [
    {url: 'https://aci.gov.it/codice-della-strada/art-145/', title_it: 'Art. 145 — Precedenza', title_ar: 'المادة 145 — الأولوية', legal_reference: 'Art. 145'},
    {url: 'https://aci.gov.it/codice-della-strada/art-40/', title_it: 'Art. 40 — Segnaletica', title_ar: 'المادة 40 — الإشارات', legal_reference: 'Art. 40'},
    {url: 'https://example.org/fake', title: 'Fake source', legal_reference: 'Art. 99'},
    {url: 'http://aci.gov.it/codice-della-strada/art-145/', title: 'Insecure source', legal_reference: 'Art. 145'}
  ],
  sourceCatalog: []
};

const officialArticle = number => ({
  articleNumber: number,
  text: `Art. ${number}. Testo ufficiale ACI recuperato per l'articolo ${number}.`,
  sourceUpdatedAt: '2026-11-30'
});

test('every valid question is sent directly to Pollinations by POST without a mode choice or Authorization header', async () => {
  const {createLegalAssistantService, POLLINATIONS_ENDPOINT} = await import('../src/legal-assistant.mjs');
  const calls = [];
  let requestedNumbers = [];
  const service = createLegalAssistantService({
    fetchImpl: async (url, init) => { calls.push({url, init}); return apiResponse('شرح تعليمي مفصل.'); },
    officialSourceProvider: async numbers => { requestedNumbers = numbers; return {articles: numbers.map(officialArticle)}; }
  });
  const result = await service.askLegalAssistant('اشرح المادة 145 في درس الأولوية', {lessonContext});
  assert.equal(result.kind, 'ai');
  assert.equal(result.verified, false);
  assert.equal(result.provider, 'Pollinations Free API Classic');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, POLLINATIONS_ENDPOINT);
  assert.equal(calls[0].init.method, 'POST');
  assert.equal(calls[0].init.credentials, 'omit');
  assert.equal(calls[0].init.referrerPolicy, 'no-referrer');
  assert.equal(calls[0].init.redirect, 'error');
  assert.equal(calls[0].init.headers['Content-Type'], 'application/json');
  assert.equal(Object.keys(calls[0].init.headers).some(key => key.toLowerCase() === 'authorization'), false);

  const payload = JSON.parse(calls[0].init.body);
  assert.equal(payload.stream, false);
  assert.equal(payload.max_tokens, 2_400);
  assert.equal(payload.temperature, 0.2);
  assert.equal(payload.messages[0].role, 'system');
  assert.match(payload.messages[0].content, /لا تضمن خلو الإجابة من الخطأ/u);
  assert.match(payload.messages[1].content, /مثال الدرس بالعربية/u);
  assert.match(payload.messages[1].content, /مثال: مركبتان تصلان إلى تقاطع غير منظم/u);
  assert.match(payload.messages[1].content, /Art\. 145\. Testo ufficiale ACI recuperato/u);
  assert.deepEqual(requestedNumbers, ['145']);
  assert.equal(result.sourceRetrievalComplete, true);
  assert.deepEqual(result.sources.map(source => source.number), ['145']);
  assert.ok(result.sources.every(source => source.retrieved === true && source.url.startsWith('https://aci.gov.it/')));
  assert.equal(result.sources[0].sourceUpdatedAt, '2026-11-30');
});

test('only sources whose official article text was retrieved are returned for display', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  const service = createLegalAssistantService({
    fetchImpl: async () => apiResponse('المادة 999 تنطبق دائمًا. https://fake.example/law'),
    officialSourceProvider: async () => ({articles: [officialArticle('40')]})
  });
  const result = await service.askLegalAssistant('اشرح المادة 145', {lessonContext});
  assert.equal(result.kind, 'ai');
  assert.deepEqual(result.sources.map(source => [source.number, source.retrieved]), [['145', false]]);
  assert.equal(result.sourceRetrievalComplete, false);
  assert.doesNotMatch(result.answer, /https?:\/\//u);
  assert.doesNotMatch(result.answer, /fake\.example/u);
  assert.doesNotMatch(JSON.stringify(result.sources.filter(source => !source.retrieved)), /fake\.example/u);
});

test('without a retrieved official article the cloud prompt states the limit and returns no legal links', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  let providerCalls = 0;
  let sentPrompt = '';
  const service = createLegalAssistantService({
    fetchImpl: async (_url, init) => {
      sentPrompt = JSON.parse(init.body).messages[1].content;
      return apiResponse('لا أستطيع تأكيد حكم قانوني دون نص رسمي.');
    },
    officialSourceProvider: async () => { providerCalls++; return {articles: []}; }
  });
  const result = await service.askLegalAssistant('سؤال عام غير مرتبط بمادة', {lessonContext: {}});
  assert.equal(result.kind, 'ai');
  assert.equal(providerCalls, 0);
  assert.deepEqual(result.sources, []);
  assert.equal(result.sourceRetrievalComplete, false);
  assert.match(sentPrompt, /non è stato recuperato il testo di alcun articolo ufficiale/u);
});

test('official source selection permits only allowlisted HTTPS ACI article URLs and limits retrieval to three', async () => {
  const {selectOfficialSources} = await import('../src/legal-assistant.mjs');
  const sources = Array.from({length: 5}, (_, index) => ({
    url: `https://aci.gov.it/codice-della-strada/art-${40 + index}/`,
    legal_reference: `Art. ${40 + index}`
  }));
  sources.push({url: 'https://aci.gov.it.evil.example/codice-della-strada/art-45/', legal_reference: 'Art. 45'});
  sources.push({url: 'https://aci.gov.it/codice-della-strada/art-45/?x=1', legal_reference: 'Art. 45'});
  const picked = selectOfficialSources('spiega questo argomento', {sources, sourceCatalog: []});
  assert.equal(picked.length, 3);
  assert.ok(picked.every(source => source.url.startsWith('https://aci.gov.it/codice-della-strada/art-')));
  const explicit = selectOfficialSources('اشرح المادة 44', {sources, sourceCatalog: []});
  assert.deepEqual(explicit.map(source => source.number), ['44']);
});

test('invalid or overlong Unicode questions are rejected before network access', async () => {
  const {createLegalAssistantService, MAX_QUESTION_LENGTH} = await import('../src/legal-assistant.mjs');
  assert.equal(MAX_QUESTION_LENGTH, 2_000);
  let calls = 0;
  const service = createLegalAssistantService({fetchImpl: async () => { calls++; return apiResponse(); }});
  for (const question of ['', '   ', '💡'.repeat(2_001)]) {
    assert.equal((await service.askLegalAssistant(question)).kind, 'invalid');
  }
  assert.equal(calls, 0);
});

test('cloud transport failures return a generic answer and never expose internal error details', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  const service = createLegalAssistantService({fetchImpl: async () => { throw new Error('private network endpoint detail'); }});
  const result = await service.askLegalAssistant('Domanda didattica?');
  assert.equal(result.kind, 'unavailable');
  assert.match(result.answer, /تعذر الحصول على إجابة سحابية/u);
  assert.doesNotMatch(result.answer, /private network endpoint detail/u);
  assert.equal(service.getLastFailure(), 'network-or-timeout');
});

test('timeout aborts pending source retrieval and returns without claiming a verified answer', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  let providerSignal;
  const service = createLegalAssistantService({
    fetchImpl: async () => apiResponse(),
    officialSourceProvider: (_numbers, {signal}) => { providerSignal = signal; return new Promise(() => {}); },
    timeoutMs: 20
  });
  const result = await service.askLegalAssistant('اشرح المادة 145', {lessonContext});
  assert.equal(result.kind, 'unavailable');
  assert.equal(providerSignal.aborted, true);
  assert.equal(result.verified, false);
  assert.equal(service.getLastFailure(), 'network-or-timeout');
});

test('non-2xx, malformed JSON, wrong content type, and oversized output fail closed', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  const cases = [
    {response: new Response('busy', {status: 503, headers: {'content-type': 'text/plain'}}), failure: 'http-or-content-type'},
    {response: new Response('not-json', {headers: {'content-type': 'application/json'}}), failure: 'invalid-json'},
    {response: new Response('plain answer', {headers: {'content-type': 'text/plain'}}), failure: 'http-or-content-type'},
    {response: new Response(JSON.stringify({choices: [{message: {content: 'x'.repeat(12_001)}}]}), {headers: {'content-type': 'application/json'}}), failure: 'empty-or-large-response'},
    {response: new Response('payment', {status: 402, headers: {'content-type': 'text/plain'}}), failure: 'payment-required'}
  ];
  for (const item of cases) {
    const service = createLegalAssistantService({fetchImpl: async () => item.response});
    const result = await service.askLegalAssistant('Domanda valida?');
    assert.equal(result.kind, 'unavailable');
    assert.equal(service.getLastFailure(), item.failure);
    assert.equal(result.verified, false);
  }
});

test('caller cancellation aborts the cloud request and does not return a late answer', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  const caller = new AbortController();
  let requestSignal;
  const service = createLegalAssistantService({fetchImpl: (_url, init) => new Promise((_, reject) => {
    requestSignal = init.signal;
    init.signal.addEventListener('abort', () => reject(new Error('aborted')), {once: true});
  }), timeoutMs: 2_000});
  const pending = service.askLegalAssistant('سؤال قابل للإلغاء', {signal: caller.signal});
  await new Promise(resolve => setImmediate(resolve));
  caller.abort();
  const result = await pending;
  assert.equal(result.kind, 'cancelled');
  assert.equal(requestSignal.aborted, true);
  assert.equal(service.getLastFailure(), null);
});
