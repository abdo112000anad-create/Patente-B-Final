'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

function workerResponse(answer = 'Risposta didattica dettagliata.', {status = 200, contentType = 'application/json; charset=utf-8', provider = 'Groq API'} = {}) {
  return new Response(JSON.stringify({answer, provider}), {status, headers: {'content-type': contentType}});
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

test('every valid text question tries Gemini first with lesson context and retrieved official text', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  const generatedPrompts = [];
  let networkCalls = 0;
  let requestedNumbers = [];
  const service = createLegalAssistantService({
    fetchImpl: async () => { networkCalls++; throw new Error('Worker is not configured'); },
    firebaseAIModelProvider: async () => ({generateContent: async prompt => {
      generatedPrompts.push(prompt);
      return {response: {text: () => 'شرح تعليمي مفصل.'}};
    }}),
    officialSourceProvider: async numbers => { requestedNumbers = numbers; return {articles: numbers.map(officialArticle)}; }
  });
  const result = await service.askLegalAssistant('اشرح المادة 145 في درس الأولوية', {lessonContext});
  assert.equal(result.kind, 'ai');
  assert.equal(result.verified, false);
  assert.equal(result.provider, 'Firebase AI Logic — gemini-3.8-flash');
  assert.equal(networkCalls, 0);
  assert.equal(generatedPrompts.length, 1);
  assert.match(fs.readFileSync(path.join(root, 'src/legal-assistant-firebase-ai.mjs'), 'utf8'), /systemInstruction: SYSTEM_PROMPT/u);
  assert.match(fs.readFileSync(path.join(root, 'src/legal-assistant-system-prompt.mjs'), 'utf8'), /لا تضمن خلو الإجابة من الخطأ/u);
  assert.match(generatedPrompts[0], /مثال الدرس بالعربية/u);
  assert.match(generatedPrompts[0], /مثال: مركبتان تصلان إلى تقاطع غير منظم/u);
  assert.match(generatedPrompts[0], /Art\. 145\. Testo ufficiale ACI recuperato/u);
  assert.deepEqual(requestedNumbers, ['145']);
  assert.equal(result.sourceRetrievalComplete, true);
  assert.deepEqual(result.sources.map(source => source.number), ['145']);
  assert.ok(result.sources.every(source => source.retrieved === true && source.url.startsWith('https://aci.gov.it/')));
  assert.equal(result.sources[0].sourceUpdatedAt, '2026-11-30');
});

test('only sources whose official article text was retrieved are returned for display', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  const service = createLegalAssistantService({
    firebaseAIModelProvider: async () => ({generateContent: async () => ({response: {text: () => 'المادة 999 تنطبق دائمًا. https://fake.example/law'}})}),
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
    firebaseAIModelProvider: async () => ({generateContent: async prompt => {
      sentPrompt = prompt;
      return {response: {text: () => 'لا أستطيع تأكيد حكم قانوني دون نص رسمي.'}};
    }}),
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
  const service = createLegalAssistantService({firebaseAIModelProvider: async () => {
    calls++;
    return {generateContent: async () => ({response: {text: () => 'answer'}})};
  }});
  for (const question of ['', '   ', '💡'.repeat(2_001)]) {
    assert.equal((await service.askLegalAssistant(question)).kind, 'invalid');
  }
  assert.equal(calls, 0);
});

test('a quota check that never settles times out safely and never reaches either cloud provider', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  let geminiCalls = 0;
  let workerCalls = 0;
  const service = createLegalAssistantService({
    quotaTimeoutMs: 15,
    quotaProvider: {checkAndUpdateQuota: () => new Promise(() => {})},
    firebaseAIModelProvider: async () => { geminiCalls++; return {generateContent: async () => ({response: {text: () => 'late'}})}; },
    workerEndpoint: 'https://patente-b-test.workers.dev',
    workerAuthProvider: async () => ({Authorization: 'Bearer test.id-token'}),
    fetchImpl: async () => { workerCalls++; return workerResponse(); }
  });
  const result = await service.askLegalAssistant('سؤال تجريبي لا يطابق سجلًا محليًا');
  assert.equal(result.kind, 'unavailable');
  assert.equal(result.quotaUnavailable, true);
  assert.equal(result.quotaFailureCode, 'quota-check-timeout');
  assert.match(result.answer, /تعذر التحقق من الحصة/u);
  assert.equal(service.getLastFailure(), 'quota-unavailable');
  assert.equal(geminiCalls, 0);
  assert.equal(workerCalls, 0);
});

test('native App Check initialization that never settles is bounded before Firestore or AI calls', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  let quotaCalls = 0;
  let geminiCalls = 0;
  let workerCalls = 0;
  const modelProvider = async () => ({generateContent: async () => {
    geminiCalls++;
    return {response: {text: () => 'late'}};
  }});
  modelProvider.initializeAppCheck = () => new Promise(() => {});
  const service = createLegalAssistantService({
    quotaTimeoutMs: 15,
    firebaseAIModelProvider: modelProvider,
    isNativeApp: () => true,
    quotaProvider: {checkAndUpdateQuota: async () => { quotaCalls++; return {allowed: true}; }},
    workerEndpoint: 'https://patente-b-test.workers.dev',
    workerAuthProvider: async () => ({Authorization: 'Bearer test.id-token'}),
    fetchImpl: async () => { workerCalls++; return workerResponse(); }
  });
  const result = await service.askLegalAssistant('سؤال لا يطابق سجلًا محليًا');
  assert.equal(result.kind, 'unavailable');
  assert.equal(result.quotaFailureCode, 'quota-check-timeout');
  assert.equal(quotaCalls, 0);
  assert.equal(geminiCalls, 0);
  assert.equal(workerCalls, 0);
});

test('Gemini and Pollinations failure without a Worker returns a generic local-safe result', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  let pollinationsCalls = 0;
  const service = createLegalAssistantService({
    fetchImpl: async url => { pollinationsCalls++; assert.match(String(url), /^https:\/\/text\.pollinations\.ai\//u); throw new Error('private network endpoint detail'); },
    firebaseAIModelProvider: async () => { throw new Error('private Firebase setup detail'); }
  });
  const result = await service.askLegalAssistant('Domanda didattica?');
  assert.equal(result.kind, 'unavailable');
  assert.match(result.answer, /تعذر الحصول على إجابة سحابية/u);
  assert.doesNotMatch(result.answer, /private network endpoint detail/u);
  assert.equal(service.getLastFailure(), 'provider-chain-failed');
  assert.equal(pollinationsCalls, 1);
});

test('Pollinations receives only the text question after Firebase failure and returns a bounded unverified answer', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  let request;
  const service = createLegalAssistantService({
    providerTimeoutMs: 100,
    firebaseAIModelProvider: async () => { throw new Error('Gemini unavailable'); },
    fetchImpl: async (url, init) => {
      request = {url: String(url), init};
      return new Response('إجابة تعليمية بالعربية. Risposta in italiano.', {headers: {'content-type': 'text/plain; charset=utf-8'}});
    }
  });
  const result = await service.askLegalAssistant('اشرح المادة 145', {lessonContext});
  assert.equal(result.kind, 'ai');
  assert.equal(result.provider, 'Pollinations.ai Free API');
  assert.equal(result.verified, false);
  assert.match(result.answer, /إجابة تعليمية/u);
  assert.doesNotMatch(result.answer, /https?:\/\//u);
  assert.equal(request.init.method, 'GET');
  assert.equal(request.init.mode, 'cors');
  assert.equal(request.init.credentials, 'omit');
  assert.equal(request.init.referrerPolicy, 'no-referrer');
  assert.equal(request.init.redirect, 'error');
  assert.deepEqual(request.init.headers, {Accept: 'text/plain'});
  const encodedPrompt = new URL(request.url).pathname.slice(1);
  const prompt = decodeURIComponent(encodedPrompt);
  assert.match(prompt, /^Sei un esperto di diritto della circolazione stradale italiana\./u);
  assert.match(prompt, /Se la domanda è in arabo, rispondi in arabo e italiano: اشرح المادة 145$/u);
  assert.doesNotMatch(prompt, /الأولوية عند التقاطعات|Testo ufficiale ACI/u);
});

test('Gemini timeout falls through to the configured Worker with only the text prompt and Firebase bearer token', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  let workerRequest;
  const service = createLegalAssistantService({
    firebaseAIModelProvider: async () => ({generateContent: (_prompt, options) => new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(new Error('Gemini timeout')), {once: true});
    })}),
    providerTimeoutMs: 15,
    workerEndpoint: 'https://patente-b-test.workers.dev',
    workerAuthProvider: async () => ({Authorization: 'Bearer test.firebase.id-token'}),
    fetchImpl: async (url, init) => {
      workerRequest = {url: String(url), init};
      return workerResponse('إجابة Groq اختبارية.', {provider: 'Groq API'});
    }
  });
  const result = await service.askLegalAssistant('اشرح المادة 145');
  assert.equal(result.kind, 'ai');
  assert.equal(result.provider, 'Groq API');
  assert.equal(result.answer, 'إجابة Groq اختبارية.');
  assert.equal(workerRequest.url, 'https://patente-b-test.workers.dev/v1/legal-assistant');
  assert.equal(workerRequest.init.headers.Authorization, 'Bearer test.firebase.id-token');
  assert.equal(workerRequest.init.credentials, 'omit');
  assert.equal(workerRequest.init.referrerPolicy, 'no-referrer');
  const payload = JSON.parse(workerRequest.init.body);
  assert.deepEqual(Object.keys(payload), ['messages']);
  assert.deepEqual(payload.messages.map(item => item.role), ['system', 'user']);
  assert.match(payload.messages[1].content, /اشرح المادة 145/u);
});

test('Gemini 429 quota exhaustion falls through to the configured Worker', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  let geminiCalls = 0;
  let workerCalls = 0;
  const service = createLegalAssistantService({
    firebaseAIModelProvider: async () => ({generateContent: async () => {
      geminiCalls++;
      throw Object.assign(new Error('provider quota exhausted'), {code: 'resource-exhausted', status: 429});
    }}),
    workerEndpoint: 'https://patente-b-test.workers.dev',
    workerAuthProvider: async () => ({Authorization: 'Bearer test.firebase.id-token'}),
    fetchImpl: async () => { workerCalls++; return workerResponse('إجابة احتياطية بعد 429.', {provider: 'Groq API'}); }
  });
  const result = await service.askLegalAssistant('اشرح المادة 145');
  assert.equal(geminiCalls, 1);
  assert.equal(workerCalls, 1);
  assert.equal(result.kind, 'ai');
  assert.equal(result.provider, 'Groq API');
  assert.match(result.answer, /بعد 429/u);
});

test('attachment failure never forwards the attachment to the text Worker', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  let workerCalls = 0;
  let modelCalls = 0;
  class FakeFileReader {
    readAsDataURL() { this.result = 'data:image/png;base64,c2lnbmFsZQ=='; this.onload(); }
  }
  const service = createLegalAssistantService({
    firebaseAIModelProvider: async () => ({generateContent: async () => {
      modelCalls++;
      throw Object.assign(new Error('Gemini media unavailable'), {status: 429});
    }}),
    isNativeApp: () => true,
    fileReaderImpl: FakeFileReader,
    workerEndpoint: 'https://patente-b-test.workers.dev',
    workerAuthProvider: async () => ({Authorization: 'Bearer test.firebase.id-token'}),
    fetchImpl: async () => { workerCalls++; return workerResponse('must not be returned'); }
  });
  const result = await service.askLegalAssistant('اشرح الإشارة', {attachments: [{name: 'signal.png', type: 'image/png', size: 4}]});
  assert.equal(modelCalls, 1);
  assert.equal(workerCalls, 0);
  assert.equal(result.kind, 'unavailable');
  assert.equal(result.provider, undefined);
});

test('overall deadline expiring during official-source retrieval prevents later Gemini or Worker calls', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  let geminiCalls = 0;
  let workerCalls = 0;
  const service = createLegalAssistantService({
    timeoutMs: 20,
    providerTimeoutMs: 10,
    officialSourceProvider: async () => {
      await new Promise(resolve => setTimeout(resolve, 60));
      return {articles: []};
    },
    firebaseAIModelProvider: async () => { geminiCalls++; return {generateContent: async () => ({response: {text: () => 'late'}})}; },
    workerEndpoint: 'https://patente-b-test.workers.dev',
    workerAuthProvider: async () => ({Authorization: 'Bearer test.firebase.id-token'}),
    fetchImpl: async () => { workerCalls++; return workerResponse(); }
  });
  const result = await service.askLegalAssistant('اشرح المادة 145', {lessonContext});
  assert.equal(result.kind, 'unavailable');
  assert.equal(service.getLastFailure(), 'network-or-timeout');
  await new Promise(resolve => setTimeout(resolve, 70));
  assert.equal(geminiCalls, 0);
  assert.equal(workerCalls, 0);
});

test('Gemini, Worker, and Pollinations failure fall back locally only after the legal gatekeeper passes', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  const providerUrls = [];
  const service = createLegalAssistantService({
    firebaseAIModelProvider: async () => { throw new Error('private Gemini detail'); },
    workerEndpoint: 'https://patente-b-test.workers.dev',
    workerAuthProvider: async () => ({Authorization: 'Bearer test.firebase.id-token'}),
    fetchImpl: async url => {
      providerUrls.push(String(url));
      if (String(url).startsWith('https://text.pollinations.ai/')) {
        return new Response('temporarily unavailable', {status: 503, headers: {'content-type': 'text/plain'}});
      }
      return workerResponse('ignored', {status: 503});
    }
  });
  const result = await service.askLegalAssistant('ما الحد الأقصى للسرعة على الطريق السريع؟');
  assert.equal(providerUrls.length, 2);
  assert.equal(providerUrls[0], 'https://patente-b-test.workers.dev/v1/legal-assistant');
  assert.match(providerUrls[1], /^https:\/\/text\.pollinations\.ai\//u);
  assert.equal(result.kind, 'local');
  assert.equal(result.provider, 'Bundled local legal reference');
  assert.equal(result.verified, false);
  assert.match(result.answer, /130/u);
});

test('timeout aborts pending source retrieval and returns without claiming a verified answer', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  let providerSignal;
  const service = createLegalAssistantService({
    officialSourceProvider: (_numbers, {signal}) => { providerSignal = signal; return new Promise(() => {}); },
    timeoutMs: 20
  });
  const result = await service.askLegalAssistant('اشرح المادة 145', {lessonContext});
  assert.equal(result.kind, 'unavailable');
  assert.equal(providerSignal.aborted, true);
  assert.equal(result.verified, false);
  assert.equal(service.getLastFailure(), 'network-or-timeout');
});

test('invalid Worker outputs and unavailable Pollinations fail closed', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  const cases = [
    {response: new Response('busy', {status: 503, headers: {'content-type': 'text/plain'}})},
    {response: new Response('not-json', {headers: {'content-type': 'application/json'}})},
    {response: new Response('plain answer', {headers: {'content-type': 'text/plain'}})},
    {response: workerResponse('x'.repeat(12_001))}
  ];
  for (const item of cases) {
    const service = createLegalAssistantService({
      firebaseAIModelProvider: async () => { throw new Error('Gemini unavailable'); },
      workerEndpoint: 'https://patente-b-test.workers.dev',
      workerAuthProvider: async () => ({Authorization: 'Bearer test.id-token'}),
      fetchImpl: async url => String(url).startsWith('https://text.pollinations.ai/')
        ? new Response('fallback unavailable', {status: 503, headers: {'content-type': 'text/plain'}})
        : item.response
    });
    const result = await service.askLegalAssistant('Domanda valida?');
    assert.equal(result.kind, 'unavailable');
    assert.equal(service.getLastFailure(), 'provider-chain-failed');
    assert.equal(result.verified, false);
  }
});

test('caller cancellation aborts the cloud request and does not return a late answer', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  const caller = new AbortController();
  let requestSignal;
  const service = createLegalAssistantService({firebaseAIModelProvider: async () => ({generateContent: (_prompt, options) => new Promise((_, reject) => {
    requestSignal = options.signal;
    requestSignal.addEventListener('abort', () => reject(new Error('aborted')), {once: true});
  })}), timeoutMs: 2_000});
  const pending = service.askLegalAssistant('سؤال قابل للإلغاء', {signal: caller.signal});
  await new Promise(resolve => setImmediate(resolve));
  caller.abort();
  const result = await pending;
  assert.equal(result.kind, 'cancelled');
  assert.equal(requestSignal.aborted, true);
  assert.equal(service.getLastFailure(), null);
});



test('Firebase AI multimodal path reads an image and sends inlineData without calling the text Worker', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  const calls = [];
  let workerCalls = 0;
  let readFile = null;
  const image = {name: 'segnale.png', type: 'image/png', size: 4};
  class FakeFileReader {
    readAsDataURL(file) {
      readFile = file;
      this.result = 'data:image/png;base64,c2lnbmFsZQ==';
      this.onload();
    }
  }
  const model = {generateContent: async parts => {
    calls.push(parts);
    return {response: {text: () => 'شرح عربي للمعلومة الظاهرة في الصورة.'}};
  }};
  const service = createLegalAssistantService({
    fetchImpl: async () => { workerCalls++; throw new Error('text Worker must not receive attachments'); },
    firebaseAIModelProvider: async () => model,
    isNativeApp: () => true,
    fileReaderImpl: FakeFileReader
  });
  const result = await service.askLegalAssistant('اشرح هذه الإشارة', {lessonContext, attachments: [image]});
  assert.equal(result.kind, 'ai');
  assert.equal(result.provider, 'Firebase AI Logic — gemini-3.8-flash');
  assert.equal(readFile, image);
  assert.equal(calls.length, 1);
  assert.match(calls[0][0].text, /اشرح هذه الإشارة/u);
  assert.equal(calls[0][1].inlineData.data, 'c2lnbmFsZQ==');
  assert.equal(calls[0][1].inlineData.mimeType, 'image/png');
  assert.match(result.answer, /شرح عربي/u);
  assert.equal(workerCalls, 0);
});

test('caller cancellation forwards AbortSignal to Firebase AI and aborts the pending model request', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  const caller = new AbortController();
  let modelSignal;
  let markStarted;
  const started = new Promise(resolve => { markStarted = resolve; });
  class FakeFileReader {
    readAsDataURL() { this.result = 'data:image/png;base64,cGljdHVyZQ=='; this.onload(); }
  }
  const model = {generateContent: (_parts, options) => new Promise((_resolve, reject) => {
    modelSignal = options.signal;
    modelSignal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), {name: 'AbortError'})), {once: true});
    markStarted(modelSignal);
  })};
  const service = createLegalAssistantService({
    fetchImpl: async () => { throw new Error('text transport must not be used for attachments'); },
    firebaseAIModelProvider: async () => model,
    fileReaderImpl: FakeFileReader
  });
  const pending = service.askLegalAssistant('اشرح الصورة', {
    signal: caller.signal,
    attachments: [{name: 'sign.png', type: 'image/png', size: 4}]
  });
  const forwardedSignal = await started;
  assert.equal(forwardedSignal, modelSignal);
  caller.abort();
  const result = await pending;
  assert.equal(result.kind, 'cancelled');
  assert.equal(modelSignal.aborted, true);
  assert.equal(service.getLastFailure(), null);
});

test('multimodal file validation accepts supported documents/audio and rejects unsupported, oversized, or excess audio inputs', async () => {
  const {validateMultimodalFiles, readFileAsBase64, analyzeImage, MAX_MULTIMODAL_FILE_BYTES} = await import('../src/legal-assistant-firebase-ai.mjs');
  const valid = validateMultimodalFiles([
    {name: 'registration.pdf', type: 'application/pdf', size: 512},
    {name: 'note.webm', type: 'audio/webm;codecs=opus', size: 1_024},
    {name: 'message.txt', type: 'text/plain', size: 20}
  ]);
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.files.map(item => item.mimeType), ['application/pdf', 'audio/webm', 'text/plain']);
  assert.equal(validateMultimodalFiles([{name: 'script.exe', type: 'application/octet-stream', size: 5}]).ok, false);
  assert.equal(validateMultimodalFiles([{name: 'large.png', type: 'image/png', size: MAX_MULTIMODAL_FILE_BYTES + 1}]).ok, false);
  assert.equal(validateMultimodalFiles([
    {name: 'one.wav', type: 'audio/wav', size: 1},
    {name: 'two.mp3', type: 'audio/mpeg', size: 1}
  ]).ok, false);
  class FakeFileReader {
    readAsDataURL() { this.result = 'data:application/pdf;base64,UEZERGF0YQ=='; this.onload(); }
  }
  assert.equal(await readFileAsBase64({name: 'read.pdf'}, {FileReaderImpl: FakeFileReader}), 'UEZERGF0YQ==');
  const response = await analyzeImage('cGljdHVyZQ==', 'ما في الصورة؟', {
    model: {generateContent: async parts => {
      assert.deepEqual(parts[1], {inlineData: {data: 'cGljdHVyZQ==', mimeType: 'image/jpeg'}});
      return {response: {text: () => 'إجابة عربية'}};
    }}
  });
  assert.equal(response, 'إجابة عربية');
});

test('cancelling a FileReader aborts the pending attachment read', async () => {
  const {readFileAsBase64} = await import('../src/legal-assistant-firebase-ai.mjs');
  const controller = new AbortController();
  let abortCalls = 0;
  class PendingFileReader {
    readAsDataURL() {}
    abort() { abortCalls++; this.onabort?.(); }
  }
  const pending = readFileAsBase64({name: 'pending.pdf'}, {FileReaderImpl: PendingFileReader, signal: controller.signal});
  controller.abort();
  await assert.rejects(pending, /file-read-aborted/u);
  assert.equal(abortCalls, 1);
});

test('Firebase AI App Check and model wiring uses the new supported model and no Gemini API key', async () => {
  const source = fs.readFileSync(path.join(root, 'src/legal-assistant-firebase-ai.mjs'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8');
  assert.match(source, /FIREBASE_AI_MODEL = 'gemini-3\.8-flash'/u);
  assert.match(source, /new checkSdk\.CustomProvider\(\{getToken/u);
  assert.match(source, /firebaseAppCheck\.initialize\(\)/u);
  assert.match(source, /getFirebaseAIModel\.initializeAppCheck = initializeAppCheck/u);
  assert.match(app, /import \{FirebaseAppCheck\} from '@capacitor-firebase\/app-check'/u);
  assert.match(app, /firebaseAppCheck:FirebaseAppCheck/u);
  assert.match(app, /void legalAssistantService\.initLegalAssistant\(\);/u);
  assert.doesNotMatch(source, /AIza[0-9A-Za-z_-]{30,}|GEMINI_API_KEY|apiKey\s*:/u);
});

test('app startup initializes native App Check before any model request without blocking text chat', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  let appCheckInitializations = 0;
  const modelProvider = async () => ({generateContent: async () => ({response: {text: () => 'إجابة نصية تعمل كالمعتاد.'}})});
  modelProvider.initializeAppCheck = async () => { appCheckInitializations++; };
  const service = createLegalAssistantService({
    firebaseAIModelProvider: modelProvider,
    isNativeApp: () => true
  });
  assert.equal(await service.initLegalAssistant(), true);
  assert.equal(appCheckInitializations, 1);
  const result = await service.askLegalAssistant('سؤال نصي');
  assert.equal(result.kind, 'ai');
  assert.match(result.answer, /إجابة نصية/u);
  assert.equal(appCheckInitializations, 1);
});

test('native App Check initialization retries after an initialization failure', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  let attempts = 0;
  const modelProvider = async () => { throw new Error('text-only questions must not initialize a model'); };
  modelProvider.initializeAppCheck = async () => {
    attempts++;
    if (attempts === 1) throw new Error('temporary initialization failure');
  };
  const service = createLegalAssistantService({firebaseAIModelProvider: modelProvider, isNativeApp: () => true});
  assert.equal(await service.initLegalAssistant(), true);
  assert.equal(await service.initLegalAssistant(), true);
  assert.equal(attempts, 2);
});

test('Fair-share arithmetic divides only the remaining daily pool across active users', async () => {
  const {calculateFairShare, DAILY_USAGE_LIMITS} = await import('../src/legal-assistant.mjs');
  assert.deepEqual(DAILY_USAGE_LIMITS, {text: 100, media: 1_500});
  assert.deepEqual(calculateFairShare({limit: 100, totalConsumed: 40, activeUsers: 3}), {activeUsers: 3, remaining: 60, availablePerUser: 20});
  assert.deepEqual(calculateFairShare({limit: 1_500, totalConsumed: 1_499, activeUsers: 4}), {activeUsers: 4, remaining: 1, availablePerUser: 0});
  assert.deepEqual(calculateFairShare({limit: 100, totalConsumed: 130, activeUsers: 0}), {activeUsers: 1, remaining: 0, availablePerUser: 0});
});

test('Firestore quota uses anonymous Auth, daily usage docs, fair-share allocation, and date-based reset', async () => {
  const {createFirestoreQuotaProvider} = await import('../src/legal-assistant.mjs');
  const records = new Map();
  let day = '2026-12-01';
  let anonymousSignIns = 0;
  const appSdk = {getApps: () => [], initializeApp: () => ({name: 'patenteb-arabic-v28'})};
  const storeSdk = {
    getFirestore: () => ({}),
    doc: (_db, collection, id) => ({path: `${collection}/${id}`}),
    async runTransaction(_db, callback) {
      const pending = new Map();
      const transaction = {
        async get(ref) {
          const value = records.get(ref.path);
          return {exists: () => value !== undefined, data: () => value};
        },
        set(ref, value) { pending.set(ref.path, structuredClone(value)); }
      };
      const result = await callback(transaction);
      for (const [key, value] of pending) records.set(key, value);
      return result;
    }
  };
  const makeProvider = uid => {
    const auth = {currentUser: uid ? {uid} : null, async authStateReady() {}};
    const authSdk = {
      getAuth: () => auth,
      async signInAnonymously() { anonymousSignIns++; auth.currentUser = {uid: 'anon-guest'}; return {user: auth.currentUser}; }
    };
    return createFirestoreQuotaProvider({
      firebaseConfig: {apiKey: 'test-key', projectId: 'test-project', appId: 'test-app'},
      getToday: () => day,
      loadSdk: async () => [appSdk, authSdk, storeSdk]
    });
  };

  const first = makeProvider(null);
  const firstStatus = await first.getQuotaStatus();
  assert.equal(anonymousSignIns, 1);
  assert.equal(firstStatus.userId, 'anon-guest');
  assert.equal(firstStatus.textRemaining, 100);
  assert.equal(firstStatus.mediaRemaining, 1_500);
  assert.equal(records.get('usage/anon-guest').userId, 'anon-guest');
  assert.equal(records.get('usage/anon-guest').lastReset, day);
  for (let index = 0; index < 20; index++) assert.equal((await first.checkAndUpdateQuota(null, 'text')).allowed, true);

  const second = makeProvider('signed-in-user-2');
  const secondStatus = await second.getQuotaStatus();
  assert.equal(secondStatus.activeUsers, 2);
  assert.equal(secondStatus.textRemaining, 40);
  assert.equal(secondStatus.mediaRemaining, 750);
  for (let index = 0; index < 40; index++) assert.equal((await second.checkAndUpdateQuota(null, 'text')).allowed, true);
  const blocked = await second.checkAndUpdateQuota(null, 'text');
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.textRemaining, 0);
  assert.equal(records.get('usage_daily/2026-12-01').textCount, 60);
  assert.equal(records.get('usage/signed-in-user-2').textCount, 40);

  day = '2026-12-02';
  const reset = await first.getQuotaStatus();
  assert.equal(reset.textCount, 0);
  assert.equal(reset.mediaCount, 0);
  assert.equal(reset.textRemaining, 100);
  assert.equal(reset.mediaRemaining, 1_500);
  assert.equal(records.get('usage/anon-guest').lastReset, day);
});

test('askLegalAssistant checks text and media quotas before Gemini or Worker', async () => {
  const {createLegalAssistantService, QUOTA_EXCEEDED_MESSAGE} = await import('../src/legal-assistant.mjs');
  const checkedTypes = [];
  let workerCalls = 0;
  let geminiProviderCalls = 0;
  const service = createLegalAssistantService({
    fetchImpl: async () => { workerCalls++; return workerResponse(); },
    firebaseAIModelProvider: async () => { geminiProviderCalls++; return {generateContent: async () => ({response: {text: () => 'unexpected'}})}; },
    quotaProvider: {
      async checkAndUpdateQuota(_userId, type) {
        checkedTypes.push(type);
        return {allowed: false, textRemaining: 0, mediaRemaining: 0, tracked: true};
      }
    }
  });
  const textResult = await service.askLegalAssistant('ما القاعدة؟');
  const mediaResult = await service.askLegalAssistant('حلّل هذه الصورة', {attachments: [{name: 'road.png', type: 'image/png', size: 10}]});
  assert.deepEqual(checkedTypes, ['text', 'media']);
  assert.equal(textResult.kind, 'quota-exceeded');
  assert.equal(textResult.answer, QUOTA_EXCEEDED_MESSAGE);
  assert.equal(mediaResult.kind, 'quota-exceeded');
  assert.equal(workerCalls, 0);
  assert.equal(geminiProviderCalls, 0);
});

test('quota provider failure returns only a matching local answer and never calls cloud providers', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  const {findLocalLegalAnswer} = await import('../src/local-legal-search.mjs');
  const cloudCalls = [];
  const failure = Object.assign(new Error('private Firestore details'), {code: 'firestore/unavailable'});
  const service = createLegalAssistantService({
    firebaseAIModelProvider: async () => { cloudCalls.push('firebase-ai'); return {generateContent: async () => ({response: {text: () => 'unexpected'}})}; },
    quotaProvider: {checkAndUpdateQuota: async () => { throw failure; }}
  });
  const question = 'ما الحد الأقصى للسرعة على الطريق السريع؟';
  const result = await service.askLegalAssistant(question);
  assert.equal(result.kind, 'local');
  assert.equal(result.answer, findLocalLegalAnswer(question).answer_ar);
  assert.ok(result.sources.length > 0);
  assert.equal(result.quotaUnavailable, true);
  assert.equal(result.quotaTrackingUnavailable, true);
  assert.equal(result.quotaFailureCode, 'firestore/unavailable');
  assert.deepEqual(cloudCalls, []);
  assert.equal(service.getLastFailure(), 'quota-unavailable');
  assert.equal(service.getLastQuotaErrorCode(), 'firestore/unavailable');
});

test('quota failure with no local match or a media attachment gives no answer and sends nothing to cloud', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  let cloudCalls = 0;
  const service = createLegalAssistantService({
    firebaseAIModelProvider: async () => { cloudCalls++; return {generateContent: async () => ({response: {text: () => 'unexpected'}})}; },
    quotaProvider: {checkAndUpdateQuota: async () => { throw Object.assign(new Error('private'), {code: 'permission-denied'}); }}
  });
  const unmatched = await service.askLegalAssistant('كم سعر سيارة مستعملة؟');
  const media = await service.askLegalAssistant('حلّل الصورة', {attachments: [{name: 'road.png', type: 'image/png', size: 10}]});
  assert.equal(unmatched.kind, 'unavailable');
  assert.match(unmatched.answer, /تعذر التحقق من الحصة/u);
  assert.match(unmatched.answer, /لا توجد إجابة محلية موثقة مناسبة/u);
  assert.equal(unmatched.quotaFailureCode, 'permission-denied');
  assert.equal(media.kind, 'unavailable');
  assert.match(media.answer, /لن يُرسل سؤالك أو مرفقك/u);
  assert.deepEqual(media.sources, []);
  assert.equal(cloudCalls, 0);
});

test('quota status waits for native App Check initialization before querying Firestore', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  const order = [];
  let finishAppCheck;
  const appCheckGate = new Promise(resolve => { finishAppCheck = resolve; });
  const modelProvider = async () => ({generateContent: async () => ({response: {text: () => 'unused'}})});
  modelProvider.initializeAppCheck = async () => {
    order.push('app-check-start');
    await appCheckGate;
    order.push('app-check-ready');
  };
  const service = createLegalAssistantService({
    isNativeApp: () => true,
    firebaseAIModelProvider: modelProvider,
    quotaProvider: {getQuotaStatus: async () => { order.push('firestore-read'); return {textRemaining: 100, mediaRemaining: 1_500}; }}
  });
  const pending = service.getQuotaStatus();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(order, ['app-check-start']);
  finishAppCheck();
  const status = await pending;
  assert.equal(status.textRemaining, 100);
  assert.deepEqual(order, ['app-check-start', 'app-check-ready', 'firestore-read']);
});
