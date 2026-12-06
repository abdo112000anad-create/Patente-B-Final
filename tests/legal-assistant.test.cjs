'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

const lessonContext = {
  titleAr: 'عنوان سياق لا يجوز إرساله لمسار النص',
  titleIt: 'Contesto segreto della lezione',
  summaryAr: 'ملخص سياق خاص بالدرس',
  sources: [
    {url: 'https://aci.gov.it/codice-della-strada/art-145/', title_it: 'Art. 145 — Precedenza', title_ar: 'المادة 145 — الأولوية', legal_reference: 'Art. 145'},
    {url: 'https://example.org/fake', title: 'Fake source', legal_reference: 'Art. 99'}
  ],
  sourceCatalog: []
};

const officialArticle = number => ({
  articleNumber: number,
  text: `Art. ${number}. Testo ufficiale ACI recuperato per l'articolo ${number}.`,
  sourceUpdatedAt: '2026-11-30'
});

function textResponse(answer = 'إجابة تعليمية بالعربية. Risposta didattica in italiano.', {status = 200, contentType = 'text/plain; charset=utf-8'} = {}) {
  return new Response(answer, {status, headers: {'content-type': contentType}});
}

async function loadService() {
  return import('../src/legal-assistant.mjs');
}

test('text questions use Pollinations directly with only the user question, not lesson or legal context', async () => {
  const {createLegalAssistantService} = await loadService();
  let request;
  let sourceCalls = 0;
  let modelCalls = 0;
  const quotaTypes = [];
  const service = createLegalAssistantService({
    fetchImpl: async (url, init) => {
      request = {url: String(url), init};
      return textResponse('شرح تعليمي. https://example.org/untrusted');
    },
    firebaseAIModelProvider: async () => { modelCalls++; throw new Error('text questions must not call Firebase AI'); },
    officialSourceProvider: async () => { sourceCalls++; throw new Error('text questions must not retrieve lesson sources'); },
    quotaProvider: {checkAndUpdateQuota: async (_userId, type) => { quotaTypes.push(type); return {allowed: false, tracked: true}; }}
  });

  const question = 'اشرح قاعدة الأولوية عند التقاطعات';
  const result = await service.askLegalAssistant(question, {lessonContext});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(result.kind, 'ai');
  assert.equal(result.provider, 'Pollinations.ai Free API Classic');
  assert.equal(result.verified, false);
  assert.match(result.answer, /شرح تعليمي/u);
  assert.doesNotMatch(result.answer, /https?:\/\//u);
  assert.equal(request.init.method, 'GET');
  assert.equal(request.init.mode, 'cors');
  assert.equal(request.init.credentials, 'omit');
  assert.equal(request.init.referrerPolicy, 'no-referrer');
  assert.equal(request.init.redirect, 'error');
  assert.deepEqual(request.init.headers, {Accept: 'text/plain'});
  const prompt = decodeURIComponent(new URL(request.url).pathname.slice(1));
  assert.match(prompt, /^Sei un esperto di diritto della circolazione stradale italiana\./u);
  assert.ok(prompt.endsWith(question));
  assert.doesNotMatch(prompt, /Contesto segreto|سياق لا يجوز|ملخص سياق|Testo ufficiale ACI|Art\. 145/u);
  assert.deepEqual(quotaTypes, ['text']);
  assert.equal(sourceCalls, 0);
  assert.equal(modelCalls, 0);
});

test('text tracking is best-effort and never blocks a text request when Firestore tracking fails', async () => {
  const {createLegalAssistantService} = await loadService();
  let pollinationsCalls = 0;
  const service = createLegalAssistantService({
    fetchImpl: async () => { pollinationsCalls++; return textResponse(); },
    quotaProvider: {checkAndUpdateQuota: async () => { throw Object.assign(new Error('private Firestore details'), {code: 'firestore/unavailable'}); }}
  });
  const result = await service.askLegalAssistant('سؤال تعليمي آمن');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(result.kind, 'ai');
  assert.equal(pollinationsCalls, 1);
  assert.equal(service.getLastQuotaErrorCode(), 'firestore/unavailable');
});

test('common personal or sensitive information is blocked before any network call', async () => {
  const {createLegalAssistantService} = await loadService();
  let calls = 0;
  const service = createLegalAssistantService({fetchImpl: async () => { calls++; return textResponse(); }});
  for (const question of [
    'اكتب إلى abdo@example.com عن الأولوية',
    'عنوان المنزل في Via Roma 12',
    'رقم الهاتف هو 333 555 7788'
  ]) {
    const result = await service.askLegalAssistant(question);
    assert.equal(result.kind, 'privacy-blocked');
    assert.equal(result.sent, false);
    assert.match(result.answer, /بيانات شخصية أو حساسة/u);
  }
  assert.equal(calls, 0);
});

test('blank questions are rejected and URL length is enforced without silent truncation or a character quota', async () => {
  const {createLegalAssistantService, MAX_POLLINATIONS_URL_BYTES} = await loadService();
  let sentQuestion = '';
  let calls = 0;
  const service = createLegalAssistantService({fetchImpl: async url => {
    calls++;
    sentQuestion = decodeURIComponent(new URL(String(url)).pathname.slice(1)).split('Domanda: ').at(-1);
    return textResponse();
  }});
  assert.equal((await service.askLegalAssistant('   ')).kind, 'invalid');
  const longButTransportable = 'x'.repeat(2_500);
  const accepted = await service.askLegalAssistant(longButTransportable);
  assert.equal(accepted.kind, 'ai');
  assert.equal(sentQuestion, longButTransportable);
  const tooLong = await service.askLegalAssistant('💡'.repeat(2_000));
  assert.equal(tooLong.kind, 'invalid');
  assert.equal(tooLong.sent, false);
  assert.match(tooLong.answer, /أطول من الحد الآمن لرابط النقل/u);
  assert.equal(calls, 1);
  assert.equal(MAX_POLLINATIONS_URL_BYTES, 7_000);
});

test('only allowlisted HTTPS ACI article URLs are eligible for source selection', async () => {
  const {selectOfficialSources} = await loadService();
  const sources = Array.from({length: 5}, (_, index) => ({
    url: `https://aci.gov.it/codice-della-strada/art-${40 + index}/`,
    legal_reference: `Art. ${40 + index}`
  }));
  sources.push({url: 'https://aci.gov.it.evil.example/codice-della-strada/art-45/', legal_reference: 'Art. 45'});
  sources.push({url: 'https://aci.gov.it/codice-della-strada/art-45/?x=1', legal_reference: 'Art. 45'});
  const picked = selectOfficialSources('spiega questo argomento', {sources, sourceCatalog: []});
  assert.equal(picked.length, 3);
  assert.ok(picked.every(source => source.url.startsWith('https://aci.gov.it/codice-della-strada/art-')));
  assert.deepEqual(selectOfficialSources('اشرح المادة 44', {sources, sourceCatalog: []}).map(source => source.number), ['44']);
});

test('network errors, service failures and timeouts may use only a matching gatekeeper-approved local record', async () => {
  const {createLegalAssistantService, LIMITED_KNOWLEDGE_WARNING} = await loadService();
  const {findLocalLegalAnswer} = await import('../src/local-legal-search.mjs');
  const question = 'ما الحد الأقصى للسرعة على الطريق السريع؟';
  const local = findLocalLegalAnswer(question);
  assert.ok(local);
  const failures = [
    {name: 'network error', fetchImpl: async () => { throw new Error('private transport detail'); }},
    {name: 'timeout', providerTimeoutMs: 10, fetchImpl: (_url, init) => new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted')), {once: true}))}
  ];
  for (const failure of failures) {
    const service = createLegalAssistantService(failure);
    const result = await service.askLegalAssistant(question);
    assert.equal(result.kind, 'local', failure.name);
    assert.equal(result.answer, `${LIMITED_KNOWLEDGE_WARNING}\n${local.answer_ar}`, failure.name);
    assert.equal(result.recordId, local.id, failure.name);
    assert.equal(result.provider, 'Bundled local legal reference', failure.name);
    assert.equal(result.verified, false, failure.name);
    assert.ok(result.sources.length > 0, failure.name);
    assert.ok(result.sources.every(source => source.bundled === true && /^https:\/\/(?:www\.normattiva\.it|aci\.gov\.it)\//u.test(source.url)), failure.name);
  }
});

test('no suitable local answer or an invalid cloud response returns unavailable instead of guessing', async () => {
  const {createLegalAssistantService} = await loadService();
  const question = 'كم سعر سيارة مستعملة؟';
  const cases = [
    {fetchImpl: async () => { throw new Error('offline'); }},
    {fetchImpl: async () => textResponse('not plain', {contentType: 'application/json'})},
    {fetchImpl: async () => textResponse('')}
  ];
  for (const options of cases) {
    const result = await createLegalAssistantService(options).askLegalAssistant(question);
    assert.equal(result.kind, 'unavailable');
    assert.match(result.answer, /لا توجد إجابة محلية موثقة مناسبة/u);
    assert.match(result.answer, /لن أخمّن/u);
    assert.equal(result.verified, false);
    assert.deepEqual(result.sources, []);
  }
});

test('attachment analysis uses Firebase AI Logic and never calls the Pollinations text endpoint', async () => {
  const {createLegalAssistantService, LIMITED_KNOWLEDGE_WARNING} = await loadService();
  let textCalls = 0;
  let modelCalls = 0;
  let readFile = null;
  const image = {name: 'segnale.png', type: 'image/png', size: 4};
  class FakeFileReader {
    readAsDataURL(file) { readFile = file; this.result = 'data:image/png;base64,c2lnbmFsZQ=='; this.onload(); }
  }
  const model = {generateContent: async parts => {
    modelCalls++;
    assert.match(parts[0].text, /شرح هذه الإشارة/u);
    assert.match(parts[0].text, /Contesto autentico della lezione/u);
    assert.equal(parts[1].inlineData.data, 'c2lnbmFsZQ==');
    assert.equal(parts[1].inlineData.mimeType, 'image/png');
    return {response: {text: () => 'شرح عربي للصورة.'}};
  }};
  const service = createLegalAssistantService({
    fetchImpl: async () => { textCalls++; throw new Error('attachments must not reach Pollinations'); },
    firebaseAIModelProvider: async () => model,
    officialSourceProvider: async numbers => ({articles: numbers.map(officialArticle)}),
    isNativeApp: () => true,
    fileReaderImpl: FakeFileReader
  });
  const result = await service.askLegalAssistant('اشرح هذه الإشارة', {lessonContext, attachments: [image]});
  assert.equal(result.kind, 'ai');
  assert.equal(result.provider, 'Firebase AI Logic — gemini-3.8-flash');
  assert.equal(result.verified, false);
  assert.equal(result.answer, `${LIMITED_KNOWLEDGE_WARNING}\nشرح عربي للصورة.`);
  assert.equal(readFile, image);
  assert.equal(modelCalls, 1);
  assert.equal(textCalls, 0);
});

test('attachment quota denial or quota-check failure stops before Firebase AI and Pollinations', async () => {
  const {createLegalAssistantService} = await loadService();
  let providerCalls = 0;
  const image = {name: 'road.png', type: 'image/png', size: 10};
  const denied = createLegalAssistantService({
    firebaseAIModelProvider: async () => { providerCalls++; return {generateContent: async () => ({response: {text: () => 'unexpected'}})}; },
    quotaProvider: {checkAndUpdateQuota: async () => ({allowed: false, mediaRemaining: 0})},
    fetchImpl: async () => { providerCalls++; return textResponse(); }
  });
  assert.equal((await denied.askLegalAssistant('حلّل الصورة', {attachments: [image]})).kind, 'quota-exceeded');
  const unavailable = createLegalAssistantService({
    firebaseAIModelProvider: async () => { providerCalls++; throw new Error('must not initialize'); },
    quotaProvider: {checkAndUpdateQuota: async () => { throw Object.assign(new Error('private'), {code: 'permission-denied'}); }},
    fetchImpl: async () => { providerCalls++; return textResponse(); }
  });
  const blocked = await unavailable.askLegalAssistant('حلّل الصورة', {attachments: [image]});
  assert.equal(blocked.kind, 'unavailable');
  assert.equal(blocked.quotaUnavailable, true);
  assert.match(blocked.answer, /لن يُرسل سؤالك أو مرفقك/u);
  assert.equal(providerCalls, 0);
});

test('multimodal validation accepts supported documents and audio, and rejects unsupported or oversized files', async () => {
  const {validateMultimodalFiles, readFileAsBase64, analyzeImage, MAX_MULTIMODAL_FILE_BYTES} = await import('../src/legal-assistant-firebase-ai.mjs');
  const valid = validateMultimodalFiles([
    {name: 'registration.pdf', type: 'application/pdf', size: 512},
    {name: 'message.txt', type: 'text/plain', size: 20}
  ]);
  assert.equal(valid.ok, true);
  assert.deepEqual(valid.files.map(item => item.mimeType), ['application/pdf', 'text/plain']);
  assert.equal(validateMultimodalFiles([{name: 'script.exe', type: 'application/octet-stream', size: 5}]).ok, false);
  assert.equal(validateMultimodalFiles([{name: 'large.png', type: 'image/png', size: MAX_MULTIMODAL_FILE_BYTES + 1}]).ok, false);
  assert.equal(validateMultimodalFiles([
    {name: 'one.wav', type: 'audio/wav', size: 1},
    {name: 'two.mp3', type: 'audio/mpeg', size: 1}
  ]).ok, false);
  class FakeFileReader { readAsDataURL() { this.result = 'data:application/pdf;base64,UEZERGF0YQ=='; this.onload(); } }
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
  class PendingFileReader { readAsDataURL() {} abort() { abortCalls++; this.onabort?.(); } }
  const pending = readFileAsBase64({name: 'pending.pdf'}, {FileReaderImpl: PendingFileReader, signal: controller.signal});
  controller.abort();
  await assert.rejects(pending, /file-read-aborted/u);
  assert.equal(abortCalls, 1);
});

test('Firebase AI wiring pins the supported model, App Check and no Gemini API key', () => {
  const source = fs.readFileSync(path.join(root, 'src/legal-assistant-firebase-ai.mjs'), 'utf8');
  const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8');
  assert.match(source, /FIREBASE_AI_MODEL = 'gemini-3\.8-flash'/u);
  assert.match(source, /new checkSdk\.CustomProvider\(\{getToken/u);
  assert.match(source, /firebaseAppCheck\.initialize\(\)/u);
  assert.match(source, /getFirebaseAIModel\.initializeAppCheck = initializeAppCheck/u);
  assert.match(app, /import \{FirebaseAppCheck\} from '@capacitor-firebase\/app-check'/u);
  assert.match(app, /firebaseAppCheck:FirebaseAppCheck/u);
  assert.match(app, /officialSourceProvider:/u);
  assert.doesNotMatch(source, /AIza[0-9A-Za-z_-]{30,}|GEMINI_API_KEY|apiKey\s*:/u);
});

test('text starts without initializing Firebase AI; App Check is initialized only for account-backed quota status', async () => {
  const {createLegalAssistantService} = await loadService();
  let appCheckInitializations = 0;
  let modelCalls = 0;
  const modelProvider = async () => { modelCalls++; throw new Error('text must not load a model'); };
  modelProvider.initializeAppCheck = async () => { appCheckInitializations++; };
  const service = createLegalAssistantService({
    fetchImpl: async () => textResponse(),
    firebaseAIModelProvider: modelProvider,
    isNativeApp: () => true,
    quotaProvider: {getQuotaStatus: async () => ({mediaRemaining: 12})}
  });
  assert.equal((await service.askLegalAssistant('سؤال تعليمي')).kind, 'ai');
  assert.equal(modelCalls, 0);
  assert.equal(appCheckInitializations, 0);
  const status = await service.getQuotaStatus();
  assert.equal(status.mediaRemaining, 12);
  assert.equal(appCheckInitializations, 1);
});

test('Firestore tracks text counts best-effort without applying a text quota and still allocates the media pool', async () => {
  const {createFirestoreQuotaProvider} = await loadService();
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
        async get(ref) { const value = records.get(ref.path); return {exists: () => value !== undefined, data: () => value}; },
        set(ref, value) { pending.set(ref.path, structuredClone(value)); }
      };
      const result = await callback(transaction);
      for (const [key, value] of pending) records.set(key, value);
      return result;
    }
  };
  const makeProvider = uid => {
    const auth = {currentUser: uid ? {uid} : null, async authStateReady() {}};
    const authSdk = {getAuth: () => auth, async signInAnonymously() { anonymousSignIns++; auth.currentUser = {uid: 'anon-guest'}; return {user: auth.currentUser}; }};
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
  assert.equal(firstStatus.textRemaining, null);
  assert.equal(firstStatus.mediaRemaining, 1_500);
  assert.equal(records.get('usage/anon-guest').lastReset, day);
  for (let index = 0; index < 120; index++) assert.equal((await first.checkAndUpdateQuota(null, 'text')).allowed, true);
  assert.equal(records.get('usage/anon-guest').textCount, 120);

  const second = makeProvider('signed-in-user-2');
  const secondStatus = await second.getQuotaStatus();
  assert.equal(secondStatus.activeUsers, 2);
  assert.equal(secondStatus.textRemaining, null);
  assert.equal(secondStatus.mediaRemaining, 750);
  const allocated = await second.checkAndUpdateQuota(null, 'media');
  assert.equal(allocated.allowed, true);
  assert.equal(allocated.mediaRemaining, 749);
  assert.equal(records.get('usage_daily/2026-12-01').textCount, 120);
  assert.equal(records.get('usage_daily/2026-12-01').mediaCount, 1);

  day = '2026-12-02';
  const reset = await first.getQuotaStatus();
  assert.equal(reset.textCount, 0);
  assert.equal(reset.mediaCount, 0);
  assert.equal(reset.textRemaining, null);
  assert.equal(reset.mediaRemaining, 1_500);
  assert.equal(records.get('usage/anon-guest').lastReset, day);
});

test('Firestore quota updates stop while a local account-deletion marker is pending', async () => {
  const {createFirestoreQuotaProvider} = await loadService();
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {configurable: true, value: {getItem: key => key === 'patente-b-pending-account-deletion:user-a' ? '1' : null}});
  let transactions = 0;
  const appSdk = {getApps: () => [], initializeApp: () => ({name: 'patenteb-arabic-v28'})};
  const authSdk = {getAuth: () => ({currentUser: {uid: 'user-a'}, async authStateReady() {}})};
  const storeSdk = {
    getFirestore: () => ({}),
    doc: (_db, collection, id) => ({path: `${collection}/${id}`}),
    async runTransaction() { transactions++; throw new Error('transaction should not start'); }
  };
  try {
    const provider = createFirestoreQuotaProvider({
      firebaseConfig: {apiKey: 'test-key', projectId: 'test-project', appId: 'test-app'},
      loadSdk: async () => [appSdk, authSdk, storeSdk]
    });
    await assert.rejects(provider.getQuotaStatus(), error => error.code === 'account-deletion-in-progress');
    assert.equal(transactions, 0);
  } finally {
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
    else delete globalThis.localStorage;
  }
});

test('media quota denial is enforced while text tracking rejection is not a quota decision', async () => {
  const {createLegalAssistantService, DAILY_USAGE_LIMITS, QUOTA_EXCEEDED_MESSAGE, LIMITED_KNOWLEDGE_WARNING} = await loadService();
  assert.deepEqual(DAILY_USAGE_LIMITS, {media: 1_500});
  const checkedTypes = [];
  let pollinationsCalls = 0;
  let modelCalls = 0;
  const service = createLegalAssistantService({
    fetchImpl: async () => { pollinationsCalls++; return textResponse(); },
    firebaseAIModelProvider: async () => { modelCalls++; return {generateContent: async () => ({response: {text: () => 'unexpected'}})}; },
    quotaProvider: {async checkAndUpdateQuota(_userId, type) {
      checkedTypes.push(type);
      return type === 'media'
        ? {allowed: false, mediaRemaining: 0, tracked: true}
        : {allowed: false, textRemaining: null, tracked: true};
    }}
  });
  const textResult = await service.askLegalAssistant('ما القاعدة؟');
  const mediaResult = await service.askLegalAssistant('حلّل هذه الصورة', {attachments: [{name: 'road.png', type: 'image/png', size: 10}]});
  assert.equal(textResult.kind, 'ai');
  assert.equal(mediaResult.kind, 'quota-exceeded');
  assert.equal(mediaResult.answer, `${LIMITED_KNOWLEDGE_WARNING}\n${QUOTA_EXCEEDED_MESSAGE}`);
  assert.deepEqual(checkedTypes, ['text', 'media']);
  assert.equal(pollinationsCalls, 1);
  assert.equal(modelCalls, 0);
});

test('overall request cancellation aborts Pollinations fetch and never returns a late answer', async () => {
  const {createLegalAssistantService} = await loadService();
  const caller = new AbortController();
  let requestSignal;
  let markStarted;
  const started = new Promise(resolve => { markStarted = resolve; });
  const service = createLegalAssistantService({fetchImpl: (_url, init) => new Promise((resolve, reject) => {
    requestSignal = init.signal;
    markStarted();
    requestSignal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), {name: 'AbortError'})), {once: true});
  })});
  const pending = service.askLegalAssistant('سؤال قابل للإلغاء', {signal: caller.signal});
  await started;
  caller.abort();
  const result = await pending;
  assert.equal(result.kind, 'cancelled');
  assert.equal(requestSignal.aborted, true);
  assert.equal(service.getLastFailure(), null);
});

test('usage fair-share arithmetic cannot create a negative media allocation', async () => {
  const {calculateFairShare} = await loadService();
  assert.deepEqual(calculateFairShare({limit: 1_500, totalConsumed: 1_499, activeUsers: 4}), {activeUsers: 4, remaining: 1, availablePerUser: 0});
  assert.deepEqual(calculateFairShare({limit: 1_500, totalConsumed: 1_600, activeUsers: 0}), {activeUsers: 1, remaining: 0, availablePerUser: 0});
});

test('an HTTP error response uses a matching gatekeeper-approved local answer', async () => {
  const {createLegalAssistantService} = await loadService();
  const result = await createLegalAssistantService({
    fetchImpl: async () => textResponse('temporarily unavailable', {status: 503})
  }).askLegalAssistant('ما الحد الأقصى للسرعة على الطريق السريع؟');
  assert.equal(result.kind, 'local');
  assert.equal(result.recordId, 1);
  assert.equal(result.verified, false);
});
