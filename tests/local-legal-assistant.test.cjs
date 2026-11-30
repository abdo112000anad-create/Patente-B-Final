'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

async function loadLocalModules() {
  const [search, service] = await Promise.all([
    import('../src/local-legal-search.mjs'),
    import('../src/legal-assistant.mjs')
  ]);
  return {search, service};
}

test('bundled database contains only the two requested topics and a source for each bilingual answer', async () => {
  const {search: {LOCAL_LEGAL_DATABASE}} = await loadLocalModules();
  const sourceFile = JSON.parse(fs.readFileSync(path.join(root, 'public/assets/local_legal_database.json'), 'utf8'));
  assert.equal(LOCAL_LEGAL_DATABASE.length, 2);
  assert.deepEqual(LOCAL_LEGAL_DATABASE, sourceFile);
  assert.deepEqual(LOCAL_LEGAL_DATABASE.map(entry => entry.id), [1, 2]);
  for (const entry of LOCAL_LEGAL_DATABASE) {
    assert.ok(entry.question_it && entry.question_ar && entry.answer_it && entry.answer_ar);
    assert.equal(entry.required_signal_groups.length, 2);
    assert.ok(entry.required_signal_groups.every(group => group.length > 0));
    assert.ok(entry.sources.length >= 1);
    assert.ok(entry.sources.every(source => /^https:\/\/(?:www\.normattiva\.it|aci\.gov\.it)\//u.test(source.url)));
  }
  assert.match(LOCAL_LEGAL_DATABASE[1].answer_it, /da destra.*salvo diversa segnalazione/u);
  assert.match(LOCAL_LEGAL_DATABASE[0].answer_it, /130 km\/h/u);
  assert.match(LOCAL_LEGAL_DATABASE[0].answer_it, /150 km\/h/u);
  assert.match(LOCAL_LEGAL_DATABASE[0].answer_it, /110 km\/h/u);
});

test('Italian search matches phrases despite accents and punctuation', async () => {
  const {search: {findLocalLegalAnswer}} = await loadLocalModules();
  assert.equal(findLocalLegalAnswer('Qual è il LIMITE di velocità sull’AUTOSTRADA?')?.id, 1);
  assert.equal(findLocalLegalAnswer('È consentito 150 sull’autostrada?')?.id, 1);
  assert.equal(findLocalLegalAnswer('A chi dare la precedenza all’incrocio?!')?.id, 2);
  assert.equal(findLocalLegalAnswer('Quale priorità vale all’intersezione?')?.id, 2);
});

test('Arabic search normalizes diacritics, alef forms, definite articles, and punctuation', async () => {
  const {search: {findLocalLegalAnswer, normalizeLegalQuery}} = await loadLocalModules();
  assert.equal(findLocalLegalAnswer('ما السَّرعة القُصوى على الطريق السريع؟')?.id, 1);
  assert.equal(findLocalLegalAnswer('لِمَن الأَفْضَلِيَّة عند التَّقاطُع؟')?.id, 2);
  assert.equal(findLocalLegalAnswer('اشرح درس الأولوية المرورية')?.id, 2);
  assert.deepEqual(normalizeLegalQuery('السَّرعة، عَلى اليمين!'), ['سرعه', 'يمين']);
});

test('empty, punctuation-only, unsupported, and ambiguous questions do not produce an answer', async () => {
  const {search: {searchLocalLegal, findLocalLegalAnswer}, service: {createLegalAssistantService}} = await loadLocalModules();
  assert.deepEqual(searchLocalLegal('   '), []);
  assert.deepEqual(searchLocalLegal('؟!!!...'), []);
  assert.deepEqual(searchLocalLegal('كم سعر سيارة مستعملة؟'), []);
  assert.deepEqual(searchLocalLegal('كم سعر الطريق السريع؟'), []);
  assert.deepEqual(searchLocalLegal('Quando chiude l’autostrada?'), []);
  assert.deepEqual(searchLocalLegal('intersezione?'), []);
  assert.equal(findLocalLegalAnswer('من له الأولوية؟'), null);
  assert.equal(findLocalLegalAnswer('150 km/h'), null);
  assert.equal(findLocalLegalAnswer('per chi ha la precedenza?'), null);
  assert.equal(findLocalLegalAnswer('velocità autostrada precedenza incrocio'), null);
  assert.equal(findLocalLegalAnswer('limite precedenza'), null);
  const service = createLegalAssistantService();
  const unsupported = await service.askLegalAssistant('كم سعر سيارة مستعملة؟');
  assert.equal(unsupported.kind, 'consent-required');
  assert.deepEqual(unsupported.sources, []);
  assert.match(unsupported.answer, /لم يُرسل السؤال/u);
});

test('local assistant returns the stored answer and citations without calling fetch or the old proxy', async () => {
  const {service: {createLegalAssistantService}} = await loadLocalModules();
  const service = createLegalAssistantService();
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => { fetchCalls++; throw new Error('unexpected network request'); };
  try {
    assert.equal(await service.initLegalAssistant(), true);
    const arabic = await service.askLegalAssistant('ما الحد الأقصى العام للسرعة على الطريق السريع؟');
    const italian = await service.askLegalAssistant('A chi bisogna dare la precedenza agli incroci?');
    assert.equal(arabic.kind, 'answer');
    assert.equal(arabic.recordId, 1);
    assert.match(arabic.answer, /130 كم\/ساعة/u);
    assert.equal(arabic.sources[0].reference, 'Art. 142, commi 1–3');
    assert.equal(italian.kind, 'answer');
    assert.equal(italian.recordId, 2);
    assert.match(italian.answer, /da destra/u);
    assert.equal(italian.sources[0].reference, 'Art. 145, comma 2');
  assert.equal(fetchCalls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('consented cloud fallback returns an unverified draft through the mocked public endpoint', async () => {
  const {service: {createLegalAssistantService}} = await loadLocalModules();
  let request;
  const service = createLegalAssistantService({
    timeoutMs: 1000,
    fetchImpl: async (url, options) => {
      request = {url, options};
      return {
        ok: true,
        headers: {get: name => name.toLowerCase() === 'content-type' ? 'text/plain; charset=utf-8' : null},
        text: async () => 'مسودة اختبارية غير موثقة.'
      };
    }
  });
  const question = 'ما المطلوب قبل التسجيل للامتحان؟';
  const result = await service.askLegalAssistant(question, {allowCloud: true});
  const url = new URL(request.url);
  const decodedPrompt = decodeURIComponent(url.pathname.slice(1));
  assert.equal(url.hostname, 'text.pollinations.ai');
  assert.ok(decodedPrompt.includes(question));
  assert.equal(request.options.method, 'GET');
  assert.equal(request.options.credentials, 'omit');
  assert.equal(request.options.mode, 'cors');
  assert.equal(result.kind, 'ai');
  assert.equal(result.answer, 'مسودة اختبارية غير موثقة.');
  assert.equal(result.verified, false);
  assert.equal(result.provider, 'Pollinations Free API Classic');
});

test('local fermata/sosta definition is source-backed to ACI article 157 and does not need cloud consent', async () => {
  const {service: {createLegalAssistantService}} = await loadLocalModules();
  let calls = 0;
  const service = createLegalAssistantService({fetchImpl: async () => { calls++; throw new Error('unexpected network request'); }});
  const answer = await service.askLegalAssistant('Qual è la differenza tra fermata e sosta?');
  assert.equal(answer.kind, 'answer');
  assert.equal(answer.recordId, 'art-157-fermata-sosta');
  assert.match(answer.answer, /brevissima durata/u);
  assert.match(answer.answer, /il conducente deve restare presente/u);
  assert.match(answer.answer, /possibilità che il conducente si allontani/u);
  assert.equal(answer.sources[0].url, 'https://www.aci.it/fileadmin/cds/art-157.php');
  assert.equal(answer.sources[0].reference, 'Art. 157, comma 1, lettere b–c');
  assert.equal(calls, 0);
});

test('offline package contains the database, and the service worker validates and caches it', () => {
  const worker = fs.readFileSync(path.join(root, 'public/sw.js'), 'utf8');
  const builder = fs.readFileSync(path.join(root, 'scripts/build-pwa.cjs'), 'utf8');
  const bundle = fs.readFileSync(path.join(root, 'public/app.bundle.js'), 'utf8');
  const database = fs.readFileSync(path.join(root, 'public/assets/local_legal_database.json'), 'utf8');
  const distDatabase = fs.readFileSync(path.join(root, 'dist/assets/local_legal_database.json'), 'utf8');
  const release = JSON.parse(fs.readFileSync(path.join(root, 'public/release.json'), 'utf8'));
  assert.match(worker, /\/assets\/local_legal_database\.json/u);
  assert.match(worker, /validJsonPayload\('\/assets\/local_legal_database\.json'/u);
  assert.match(worker, /hasCompatibleOfflineData/u);
  assert.match(builder, /fs\.cpSync\(publicDir, dist, \{recursive: true\}\)/u);
  assert.match(bundle, /Il limite massimo ordinario in autostrada è 130 km\/h/u);
  assert.ok(database.includes('"id": 1') && database.includes('"id": 2'));
  assert.equal(distDatabase, database);
  assert.equal(release.localLegalDatabaseSha256, require('node:crypto').createHash('sha256').update(database).digest('hex'));
});

test('assistant UI appears on course and lesson screens, stays off home, and limits source links to trusted hosts', () => {
  const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8');
  const ui = fs.readFileSync(path.join(root, 'src/legal-assistant-ui.mjs'), 'utf8');
  assert.match(app, /legalAssistantUI\.setVisible\(view === 'lessons' \|\| view === 'lesson'\)/u);
  assert.match(ui, /new Set\(\['www\.normattiva\.it', 'normattiva\.it', 'aci\.gov\.it', 'www\.aci\.it', 'www\.gazzettaufficiale\.it'\]\)/u);
  assert.match(ui, /link\.rel = 'noopener noreferrer'/u);
  assert.match(ui, /content\.append\(link\)/u);
  assert.match(ui, /لن أرسل السؤال إلى أي خدمة خارجية إلا بعد تفعيل موافقة الإرسال باختيار «سحابي» لهذا السؤال/u);
  assert.match(ui, /legalAssistantCloudConsent/u);
  assert.match(ui, /CLOUD_DRAFT_NOTICE/u);
  assert.match(ui, /mode === 'cloud'/u);
  assert.match(ui, /const mode = cloudConsent\?\.checked === true \? 'cloud' : 'local'/u);
  assert.match(ui, /لا يوجد بحث ويب حي/u);
  assert.doesNotMatch(ui, /localStorage|sessionStorage/u);
});
