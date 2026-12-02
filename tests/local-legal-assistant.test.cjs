'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

async function loadLocalModules() {
  const [search, service] = await Promise.all([
    import('../src/local-legal-search.mjs'),
    import('../src/legal-assistant.mjs')
  ]);
  return {search, service};
}

test('bundled local reference database has bilingual records and official-source URLs', async () => {
  const {search: {LOCAL_LEGAL_DATABASE}} = await loadLocalModules();
  const sourceFile = JSON.parse(read('public/assets/local_legal_database.json'));
  assert.equal(LOCAL_LEGAL_DATABASE.length, 3);
  assert.deepEqual(LOCAL_LEGAL_DATABASE, sourceFile);
  assert.deepEqual(LOCAL_LEGAL_DATABASE.map(entry => entry.id), [1, 2, 3]);
  for (const entry of LOCAL_LEGAL_DATABASE) {
    assert.ok(entry.question_it && entry.question_ar && entry.answer_it && entry.answer_ar);
    assert.ok(entry.sources.length >= 1);
    assert.ok(entry.sources.every(source => /^https:\/\/(?:www\.normattiva\.it|aci\.gov\.it)\//u.test(source.url)));
  }
  assert.match(LOCAL_LEGAL_DATABASE[1].answer_it, /da destra.*salvo diversa segnalazione/u);
});

test('local reference search normalizes Italian accents and Arabic punctuation; text answers use Pollinations directly', async () => {
  const {search: {findLocalLegalAnswer, normalizeLegalQuery}, service: {createLegalAssistantService}} = await loadLocalModules();
  assert.equal(findLocalLegalAnswer('Qual è il LIMITE di velocità sull’AUTOSTRADA?')?.id, 1);
  assert.equal(findLocalLegalAnswer('A chi dare la precedenza all’incrocio?!')?.id, 2);
  assert.equal(findLocalLegalAnswer('ما السَّرعة القُصوى على الطريق السريع؟')?.id, 1);
  assert.deepEqual(normalizeLegalQuery('السَّرعة، عَلى اليمين!'), ['سرعه', 'يمين']);

  const requests = [];
  let modelCalls = 0;
  const service = createLegalAssistantService({
    fetchImpl: async (url, init) => {
      requests.push({url: String(url), init});
      return new Response('Risposta Pollinations didattica.', {headers: {'content-type': 'text/plain; charset=utf-8'}});
    },
    firebaseAIModelProvider: async () => { modelCalls++; throw new Error('text must not use Firebase AI'); }
  });
  const result = await service.askLegalAssistant('A chi bisogna dare la precedenza agli incroci?');
  assert.equal(result.kind, 'ai');
  assert.equal(result.recordId, undefined);
  assert.equal(result.answer, 'Risposta Pollinations didattica.');
  assert.equal(result.provider, 'Pollinations.ai Free API Classic');
  assert.equal(requests.length, 1);
  assert.equal(requests[0].init.method, 'GET');
  assert.ok(decodeURIComponent(new URL(requests[0].url).pathname).includes('A chi bisogna dare la precedenza'));
  assert.equal(modelCalls, 0);
});

test('empty questions are rejected and valid text questions go to Pollinations without a daily text quota', async () => {
  const {service: {createLegalAssistantService}} = await loadLocalModules();
  const requests = [];
  let modelCalls = 0;
  const service = createLegalAssistantService({
    fetchImpl: async url => {
      requests.push(String(url));
      return new Response('Risposta didattica Pollinations.', {headers: {'content-type': 'text/plain; charset=utf-8'}});
    },
    firebaseAIModelProvider: async () => { modelCalls++; throw new Error('text must not use Firebase AI'); }
  });
  assert.equal((await service.askLegalAssistant('   ')).kind, 'invalid');
  const matching = await service.askLegalAssistant('ما الحد الأقصى للسرعة على الطريق السريع؟');
  const unmatched = await service.askLegalAssistant('كم سعر سيارة مستعملة؟');
  assert.equal(matching.kind, 'ai');
  assert.equal(unmatched.kind, 'ai');
  assert.equal(requests.length, 2);
  assert.equal(modelCalls, 0);
  assert.equal(matching.provider, 'Pollinations.ai Free API Classic');
  const prompts = requests.map(url => decodeURIComponent(new URL(url).pathname));
  assert.ok(prompts.some(prompt => prompt.endsWith('ما الحد الأقصى للسرعة على الطريق السريع؟')));
  assert.ok(prompts.some(prompt => prompt.endsWith('كم سعر سيارة مستعملة؟')));
});

test('bundled local database remains an offline asset and is used only by the gated fallback path', () => {
  const worker = read('public/sw.js');
  const builder = read('scripts/build-pwa.cjs');
  const bundle = read('public/app.bundle.js');
  const database = read('public/assets/local_legal_database.json');
  const distDatabase = read('dist/assets/local_legal_database.json');
  const release = JSON.parse(read('public/release.json'));
  assert.match(worker, /\/assets\/local_legal_database\.json/u);
  assert.match(worker, /validJsonPayload\('\/assets\/local_legal_database\.json'/u);
  assert.match(worker, /hasCompatibleOfflineData/u);
  assert.match(builder, /fs\.cpSync\(publicDir, dist, \{recursive: true\}\)/u);
  assert.equal(distDatabase, database);
  assert.match(read('src/legal-assistant.mjs'), /findLocalLegalAnswer\(/u);
  assert.match(bundle, /findLocalLegalAnswer\(/u);
  assert.equal(release.localLegalDatabaseSha256, crypto.createHash('sha256').update(database).digest('hex'));
});

test('active assistant appears only on Android lesson screens and separately validates retrieved cloud and bundled local citations', () => {
  const app = read('src/app.js');
  const ui = read('src/legal-assistant-ui.mjs');
  assert.match(app, /legalAssistantUI\.setVisible\(view === 'lessons' \|\| view === 'lesson'\)/u);
  assert.match(ui, /!bundled && source\?\.retrieved !== true/u);
  assert.match(ui, /aci\.gov\.it/u);
  assert.match(ui, /www\.normattiva\.it/u);
  assert.match(ui, /link\.rel = 'noopener noreferrer'/u);
  assert.doesNotMatch(ui, /legalAssistantLocalMode|legalAssistantCloudConsent|mode-switch/u);
});
