'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {execFileSync} = require('node:child_process');
const root = path.resolve(__dirname, '..');
const readJson = name => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
const digest = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const expected = {
  danni: ['أضرار', 42, '0692eae908146cf86d96f77043fd20bcbc2968e33055895d784d2189bf74de0b', 1, '65ab47ee3596800493d3e551166dea33f56a6f9c9cc58c70ff6232a279240b34'],
  ridurre: ['يقلّل / يخفض', 46, '79ea04e3aa2594f5c771a4bebd5cc848dd3305783d082ef4ab67423a186bd83d', 9, '247c37cb2858c1f01879d420a2cdd58a1e57c57c60b844ff35716f6dc8585b1d'],
  provenienti: ['قادم', 46, '43367cea5eb81eebb06325771bb6c9c0f73a82b449cb5af211214f89e85c3462', 0, '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945'],
  giungendo: ['عند الوصول (إلى)؛ وفي سياق الاقتراب من التقاطع: عند الاقتراب (من)', 46, '1853e9b64b19e06175be5e2388ea9337c506844e7c4c04b11fbb7bb7edb25eea', 0, '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945'],
  pressione: ['الضغط', 35, '15d2f258727471c8862abc925336bb5c89261a41146233639373a6f588b70891', 3, 'a1d0047cf3040953113fc48e3dae45d7a72fa965068685fb0ac19a84d77f3cf5'],
  aumenta: ['يزيد / تزداد (بحسب الفاعل والسياق)', 43, '4f11b82ef2a6069c990d08362b15ee65658b263bfdac666875186800856a1abd', 2, '9bd54140cd565c4de8f9d6c5a3c2ec0b4696596e1fea1adac0c5c80ea20b663c'],
  principali: ['رئيسية', 80, '7b8a49779e4fb2d0570b394eb53a8c7afc8d873a071ccca37e6d7f068eede3fa', 14, '939b83f2e1d5af65f1ac8ba9690ed953ff60db088196f748edbc328810817aa4'],
  lavori: ['أعمال / أشغال', 37, '098030266bf038d158c1260d61300590e13cdf478e93f591791ec1fc9ec61442', 3, '35bc3a6fcc1e607e2b75ec54d1451296bdc9658739a39ca640d11ff5fe18c19f'],
  titolare: ['حامل رخصة القيادة', 37, '54168ef5fb24441533a8f409c2251cf9849823cd1f00325b2825c32350a36562', 0, '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945'],
  simbolo: ['رمز', 70, '04e763a4eb393d6f82b2912e97b0869065b3a2767fdf055b2479b95b1e678f3b', 2, '7dcca27ba8cc4080d5991010699ba3040b6b46b76f76f83597eb87429cb03c9f'],
};

test('ten contextual app reviews retain their question and lesson scope', () => {
  const questions = readJson('data/questions.json').questions;
  const lessons = readJson('data/lessons.json');
  for (const [word, [, qCount, qHash, lCount, lHash]] of Object.entries(expected)) {
    const regex = new RegExp(`\\b${word}\\b`, 'iu');
    const rows = questions.filter(q => regex.test(q.it)).map(({id, it, ar, answer}) => ({id, it, ar, answer}));
    const fields = [];
    function walk(value, p) {
      if (typeof value === 'string' && regex.test(value)) fields.push([p, value]);
      else if (value && typeof value === 'object') for (const [key, child] of Object.entries(value)) walk(child, `${p}/${key}`);
    }
    walk(lessons, '');
    assert.equal(rows.length, qCount, word);
    assert.equal(digest(rows), qHash, `${word}: question contexts changed; re-audit`);
    assert.equal(fields.length, lCount, word);
    assert.equal(digest(fields), lHash, `${word}: lesson contexts changed; re-audit`);
  }
});

test('reviewed rows agree across JSON, runtime lookup and SQLite without claiming owner approval', async () => {
  const dictionary = readJson('data/italian_arabic_dictionary_lookup.json');
  const reviews = readJson('data/dictionary_context_reviews_v79.json');
  const byWord = new Map(dictionary.entries.map(row => [row.word, row]));
  const translation = await import(path.join(root, 'src/lesson-translation.mjs'));
  translation.setGeneratedDictionary(dictionary.entries);
  const py = `import json,sqlite3,sys\ndb=sqlite3.connect(sys.argv[1])\nprint(json.dumps({'rows':db.execute("SELECT Italian_Word, Arabic_Translation, Source, Provider, Status, Review_Required, Note FROM Dictionary WHERE Provider='project-contextual-audit' AND Status='reviewed_override' ORDER BY Italian_Word").fetchall(), 'meta':dict(db.execute('SELECT Key,Value FROM Metadata')), 'integrity':db.execute('PRAGMA integrity_check').fetchone()[0]},ensure_ascii=False))`;
  const sqlite = JSON.parse(execFileSync('python3', ['-c', py, path.join(root, 'android/app/src/main/assets/dictionary.db')], {encoding: 'utf8'}));
  const scopedRows = sqlite.rows.filter(row => Object.hasOwn(reviews, row[0]));
  assert.equal(sqlite.integrity, 'ok');
  assert.equal(sqlite.meta.project_context_reviews_v79, '10');
  assert.equal(Number(sqlite.meta.owner_approved_override_rows), dictionary.entries.filter(r => ['Abdul', 'owner-approved-override'].includes(r.provider) && r.status === 'reviewed_override' && r.review_required === 0).length);
  assert.equal(dictionary.metadata.entries_with_safe_ui_fallback, dictionary.entries.filter(r => !!r.ui_fallback_ar?.trim()).length);
  assert.equal(dictionary.metadata.review_required_entries, dictionary.entries.filter(r => r.review_required === 1).length);
  assert.equal(dictionary.metadata.project_context_reviews_v79, 10);
  assert.equal(scopedRows.length, 10);
  for (const [word, [arabic]] of Object.entries(expected)) {
    const row = byWord.get(word);
    assert.equal(reviews[word].translation_ar, arabic);
    assert.equal(row.translation_ar, arabic);
    assert.equal(row.provider, 'project-contextual-audit');
    assert.equal(row.status, 'reviewed_override');
    assert.equal(row.review_required, 0);
    assert.match(row.note, /وليست موافقة من المالك/u);
    assert.equal(row.source, reviews[word].source);
    assert.equal(translation.translateTappedWord(word, []).arabic, arabic);
    assert.deepEqual(scopedRows.find(r => r[0] === word), [word, arabic, row.source, row.provider, row.status, 0, row.note]);
  }
  for (const word of ['prescrizione', 'infortunato', 'intralcio', 'posizione', 'forte', 'viaggia']) {
    assert.equal(byWord.get(word).review_required, 1, word);
  }
});

test('Q19550 is translated as a prohibition in both question datasets without changing its answer or metadata', () => {
  const expectedQuestion = {
    id: 19550,
    it: 'Il segnale raffigurato vieta il sorpasso fra autoveicoli, anche se la manovra può compiersi entro la semicarreggiata',
    answer: 'VERO',
    topic: 'Segnali di divieto',
    page: 266,
    hasFigureRef: true,
    ar: 'الإشارة الموضَّحة تحظر تجاوز المركبات بعضها بعضًا، حتى لو أمكن إتمام المناورة داخل نصف الطريق المخصَّص لاتجاه سير واحد.',
    image: '/quiz-images/49d1253347bba2fff905.jpg',
  };
  const datasets = ['data/questions.json', 'data/questions.it.json'].map(name => readJson(name).questions);
  const records = datasets.map(rows => rows.find(q => q.id === 19550));
  assert.deepEqual(records[0], expectedQuestion);
  assert.deepEqual(records[1], expectedQuestion);
  assert.deepEqual(records[0], records[1]);
});
