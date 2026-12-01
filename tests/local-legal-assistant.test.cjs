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

function apiResponse(content = 'Risposta generata per il test.') {
  return new Response(JSON.stringify({choices: [{message: {content}}]}), {status: 200, headers: {'content-type': 'application/json; charset=utf-8'}});
}

test('bundled local reference database has bilingual records and official-source URLs', async () => {
  const {search: {LOCAL_LEGAL_DATABASE}} = await loadLocalModules();
  const sourceFile = JSON.parse(read('public/assets/local_legal_database.json'));
  assert.equal(LOCAL_LEGAL_DATABASE.length, 2);
  assert.deepEqual(LOCAL_LEGAL_DATABASE, sourceFile);
  assert.deepEqual(LOCAL_LEGAL_DATABASE.map(entry => entry.id), [1, 2]);
  for (const entry of LOCAL_LEGAL_DATABASE) {
    assert.ok(entry.question_it && entry.question_ar && entry.answer_it && entry.answer_ar);
    assert.ok(entry.sources.length >= 1);
    assert.ok(entry.sources.every(source => /^https:\/\/(?:www\.normattiva\.it|aci\.gov\.it)\//u.test(source.url)));
  }
  assert.match(LOCAL_LEGAL_DATABASE[1].answer_it, /da destra.*salvo diversa segnalazione/u);
});

test('local reference search normalizes Italian accents and Arabic punctuation and remains fallback-only after cloud attempts', async () => {
  const {search: {findLocalLegalAnswer, normalizeLegalQuery}, service: {createLegalAssistantService}} = await loadLocalModules();
  assert.equal(findLocalLegalAnswer('Qual è il LIMITE di velocità sull’AUTOSTRADA?')?.id, 1);
  assert.equal(findLocalLegalAnswer('A chi dare la precedenza all’incrocio?!')?.id, 2);
  assert.equal(findLocalLegalAnswer('ما السَّرعة القُصوى على الطريق السريع؟')?.id, 1);
  assert.deepEqual(normalizeLegalQuery('السَّرعة، عَلى اليمين!'), ['سرعه', 'يمين']);

  let calls = 0;
  const service = createLegalAssistantService({fetchImpl: async () => { calls++; return apiResponse('Risposta cloud.'); }});
  const result = await service.askLegalAssistant('A chi bisogna dare la precedenza agli incroci?');
  assert.equal(result.kind, 'ai');
  assert.equal(result.recordId, undefined);
  assert.equal(result.answer, 'Risposta cloud.');
  assert.equal(calls, 1);
});

test('empty questions are rejected, but unmatched or locally matching valid questions are sent directly to cloud without consent', async () => {
  const {service: {createLegalAssistantService}} = await loadLocalModules();
  const calls = [];
  const service = createLegalAssistantService({fetchImpl: async (url, init) => { calls.push({url, init}); return apiResponse('Risposta didattica cloud.'); }});
  assert.equal((await service.askLegalAssistant('   ')).kind, 'invalid');
  const matching = await service.askLegalAssistant('ما الحد الأقصى للسرعة على الطريق السريع؟');
  const unmatched = await service.askLegalAssistant('كم سعر سيارة مستعملة؟');
  assert.equal(matching.kind, 'ai');
  assert.equal(unmatched.kind, 'ai');
  assert.equal(calls.length, 2);
  assert.ok(calls.every(call => call.url === 'https://text.pollinations.ai/openai' && call.init.method === 'POST'));
  assert.ok(calls.every(call => !Object.keys(call.init.headers).some(key => key.toLowerCase() === 'authorization')));
  assert.ok(calls.every(call => JSON.parse(call.init.body).messages[1].content.includes('Domanda dell\'utente')));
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
