'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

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



test('Firebase AI multimodal path reads an image with FileReader and sends inlineData without calling Pollinations', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  const calls = [];
  let pollinationsCalls = 0;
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
    fetchImpl: async () => { pollinationsCalls++; throw new Error('text provider must not receive attachments'); },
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
  assert.equal(pollinationsCalls, 0);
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
  const modelProvider = async () => { throw new Error('text-only questions must not initialize a model'); };
  modelProvider.initializeAppCheck = async () => { appCheckInitializations++; };
  const service = createLegalAssistantService({
    firebaseAIModelProvider: modelProvider,
    isNativeApp: () => true,
    fetchImpl: async () => apiResponse('إجابة نصية تعمل كالمعتاد.')
  });
  assert.equal(await service.initLegalAssistant(), true);
  assert.equal(appCheckInitializations, 1);
  const result = await service.askLegalAssistant('سؤال نصي');
  assert.equal(result.kind, 'ai');
  assert.match(result.answer, /إجابة نصية/u);
  assert.equal(appCheckInitializations, 1);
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

test('askLegalAssistant checks text and media quotas before Pollinations or Gemini', async () => {
  const {createLegalAssistantService, QUOTA_EXCEEDED_MESSAGE} = await import('../src/legal-assistant.mjs');
  const checkedTypes = [];
  let pollinationsCalls = 0;
  let geminiProviderCalls = 0;
  const service = createLegalAssistantService({
    fetchImpl: async () => { pollinationsCalls++; return apiResponse(); },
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
  assert.equal(pollinationsCalls, 0);
  assert.equal(geminiProviderCalls, 0);
});

test('quota provider failure blocks the cloud call without changing provider fallback behavior', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  let calls = 0;
  const service = createLegalAssistantService({
    fetchImpl: async () => { calls++; return apiResponse(); },
    quotaProvider: {checkAndUpdateQuota: async () => { throw new Error('Firestore unavailable'); }}
  });
  const result = await service.askLegalAssistant('ما القاعدة؟');
  assert.equal(result.kind, 'unavailable');
  assert.equal(result.quotaUnavailable, true);
  assert.match(result.answer, /تعذر التحقق من الحصة اليومية/u);
  assert.equal(calls, 0);
  assert.equal(service.getLastFailure(), 'quota-unavailable');
});
