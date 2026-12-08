'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

async function load() {
  const [search, assistant] = await Promise.all([
    import('../src/local-legal-search.mjs'),
    import('../src/legal-assistant.mjs')
  ]);
  return {search, assistant};
}

test('the bundled legal database contains 36 bilingual, source-linked records', async () => {
  const {search: {LOCAL_LEGAL_DATABASE}} = await load();
  const sourceFile = JSON.parse(read('public/assets/local_legal_database.json'));
  assert.equal(LOCAL_LEGAL_DATABASE.length, 36);
  assert.deepEqual(LOCAL_LEGAL_DATABASE, sourceFile);
  assert.deepEqual(LOCAL_LEGAL_DATABASE.map(entry => entry.id), Array.from({length: 36}, (_, index) => index + 1));
  assert.equal(new Set(LOCAL_LEGAL_DATABASE.map(entry => entry.topic)).size, 33);
  const topics = LOCAL_LEGAL_DATABASE.map(entry => entry.topic.toLocaleLowerCase('it'));
  for (const required of ['alcol', 'segnaletica', 'precedenza', 'sorpasso', 'fermata', 'illuminazione', 'carico', 'rimorchi', 'cinture', 'documenti', 'assicurazione', 'incidente', 'ambiente', 'velocità', 'distanza']) {
    assert.ok(topics.some(topic => topic.includes(required)), `missing required topic: ${required}`);
  }
  for (const entry of LOCAL_LEGAL_DATABASE) {
    assert.ok(entry.question_it && entry.question_ar && entry.answer_it && entry.answer_ar);
    assert.match(entry.translationStatus, /ترجمة آلية غير مراجعة بشريًا/u);
    assert.ok(entry.sources.length > 0);
    assert.ok(entry.sources.every(source => /^https:\/\/(?:www\.)?(?:normattiva\.it|aci\.gov\.it|aci\.it|gazzettaufficiale\.it|mit\.gov\.it)\//u.test(source.url)));
  }
  assert.match(LOCAL_LEGAL_DATABASE[1].answer_it, /da destra.*salvo diversa segnalazione/u);
});

test('local search normalizes Arabic and Italian spelling and applies 60 percent coverage', async () => {
  const {search: {findLocalLegalAnswer, normalizeLegalQuery, searchLocalLegal, MINIMUM_QUERY_COVERAGE, levenshteinDistance}} = await load();
  assert.equal(findLocalLegalAnswer('Qual è il LIMITE di velocità sull’AUTOSTRADA?')?.id, 1);
  assert.equal(findLocalLegalAnswer('A chi dare la precedenza all’incrocio?!')?.id, 2);
  assert.equal(findLocalLegalAnswer('ما السَّرعة القُصوى على الطريق السريع؟')?.id, 1);
  assert.deepEqual(normalizeLegalQuery('السَّرعة، عَلى اليمين!'), ['سرعه', 'يمين']);
  assert.equal(MINIMUM_QUERY_COVERAGE, 0.6);
  assert.equal(levenshteinDistance('velocita', 'velocitaa'), 1);
  assert.equal(findLocalLegalAnswer('limite velocitaa autostrada')?.id, 1);
  assert.equal(searchLocalLegal('limite autostrada xyz')[0]?.queryCoverage, 2 / 3);
  assert.equal(findLocalLegalAnswer('gatto blu misterioso'), null);
});

test('service returns only gatekeeper-approved local records or the explicit out-of-scope fallback', async () => {
  const {search: {LOCAL_LEGAL_DATABASE}, assistant: {createLegalAssistantService, OUT_OF_SCOPE_MESSAGE}} = await load();
  const service = createLegalAssistantService();
  const result = await service.askLegalAssistant(LOCAL_LEGAL_DATABASE[0].question_ar);
  assert.equal(result.kind, 'local');
  assert.equal(result.recordId, 1);
  assert.equal(result.provider, 'Local Knowledge Base');
  assert.equal(result.verified, false);
  const unrelated = await service.askLegalAssistant('هل تبيعون سيارة مستعملة؟');
  assert.equal(unrelated.answer, OUT_OF_SCOPE_MESSAGE);
});

test('database stays bundled for offline use and its published digest matches the asset', () => {
  const worker = read('public/sw.js');
  const database = read('public/assets/local_legal_database.json');
  const distDatabase = read('dist/assets/local_legal_database.json');
  const release = JSON.parse(read('public/release.json'));
  assert.match(worker, /\/assets\/local_legal_database\.json/u);
  assert.match(worker, /hasCompatibleOfflineData/u);
  assert.equal(distDatabase, database);
  assert.equal(release.localLegalDatabaseSha256, crypto.createHash('sha256').update(database).digest('hex'));
});
