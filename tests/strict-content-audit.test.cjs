'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {auditProjectData} = require('../scripts/strict-content-audit.cjs');

const root = path.join(__dirname, '..');
function loadData() {
  return {
    database: JSON.parse(fs.readFileSync(path.join(root, 'public/assets/local_legal_database.json'), 'utf8')),
    course: JSON.parse(fs.readFileSync(path.join(root, 'data/lessons.json'), 'utf8')),
    support: JSON.parse(fs.readFileSync(path.join(root, 'data/lesson-support.json'), 'utf8'))
  };
}
function cloneData() {
  return structuredClone(loadData());
}

test('strict content audit passes the actual legal database, all 50 lessons, and their support records', () => {
  const result = auditProjectData(loadData());
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.summary, {
    databaseRecords: 2,
    modules: 11,
    lessons: 50,
    supportRecords: 50
  });
});

test('strict content audit rejects a missing or mismatched legal citation/source', () => {
  const data = cloneData();
  data.database[0].answer_ar = data.database[0].answer_ar.replace(/المادة\s*\d+/gu, 'القانون');
  const missingCitation = auditProjectData(data);
  assert.ok(missingCitation.errors.some(error => error.includes('database record 1.answer_ar: missing المادة citation')));

  const mismatch = cloneData();
  mismatch.database[0].sources[0].reference = 'Art. 145, comma 1';
  const badSource = auditProjectData(mismatch);
  assert.ok(badSource.errors.some(error => error.includes('does not match the answer')));
});

test('strict content audit accepts an official source for each article explicitly cited in an answer', () => {
  const data = cloneData();
  data.database[0].answer_it += ' Nel primo triennio dal conseguimento delle patenti indicate, si applica anche l’art. 117, comma 2.';
  data.database[0].answer_ar += ' كما تسري المادة 117، الفقرة 2، خلال السنوات الثلاث الأولى للرخص المعنية.';
  data.database[0].sources.push({
    name: 'Normattiva — testo ufficiale vigente, art. 117',
    url: 'https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:1992-04-30;285~art117!vig=',
    reference: 'Art. 117, comma 2'
  });

  const result = auditProjectData(data);
  assert.deepEqual(result.errors, []);
});

test('strict content audit rejects incomplete bilingual lesson checks', () => {
  const data = cloneData();
  data.course.modules[0].lessons[0].quickChecks.pop();
  data.course.modules[0].lessons[1].summaryAr = '';
  const result = auditProjectData(data);
  assert.ok(result.errors.some(error => error.includes('lesson u1-l1.quickChecks: expected exactly three')));
  assert.ok(result.errors.some(error => error.includes('lesson u1-l2.summaryAr: missing or too short')));
});

test('strict content audit rejects missing or desynchronized lesson-support data', () => {
  const data = cloneData();
  delete data.support.lessons['u1-l1'];
  data.support.lessons['u1-l2'].quick_check[0].answer = 'FALSO';
  const result = auditProjectData(data);
  assert.ok(result.errors.some(error => error.includes('missing record for u1-l1')));
  assert.ok(result.errors.some(error => error.includes('quick_check[0]: does not match the source lesson')));
});

test('evidence-backed course corrections stay synchronized across lessons, support, and legal sources', () => {
  const data = loadData();
  const lessons = new Map(data.course.modules.flatMap(module => module.lessons).map(lesson => [lesson.id, lesson]));
  const roadBasics = data.course.modules.find(module => module.module_id === 'road-basics');

  assert.match(roadBasics.quiz[0].prompt_it, /corsia di marcia/u);
  assert.match(roadBasics.objectives_ar[0], /حارة السير الواحدة/u);
  assert.match(lessons.get('u1-l3').summaryIt, /campo di visibilità/u);
  assert.match(lessons.get('u1-l3').summaryAr, /مجال رؤيته/u);
  assert.match(lessons.get('u3-l2').summaryIt, /sgomberare prima dell’accensione del rosso/u);
  assert.match(lessons.get('u4-l3').quickChecks[1].qIt, /veicolo fermo o rallentato/u);
  assert.equal(lessons.get('u4-l3').quickChecks[1].a, 'FALSO');
  assert.ok(data.support.lessons['u4-l3'].sources.some(source => source.url.endsWith('/art-191/')));
  assert.match(lessons.get('u5-l2').quickChecks[1].qIt, /distanza laterale/u);
  assert.match(lessons.get('u8-l3').summaryIt, /sul proprietario/u);
  assert.match(lessons.get('u11-l5').summaryAr, /استقرار المركبة/u);
  assert.match(data.database[0].answer_it, /art\. 117, comma 2/iu);
  assert.ok(data.database[0].sources.some(source => source.reference === 'Art. 117, comma 2'));

  for (const [id, lesson] of lessons) {
    const support = data.support.lessons[id];
    assert.equal(support.heading_ar, lesson.titleAr, `${id} Arabic heading`);
    assert.equal(support.quick_check.length, 3, `${id} support check count`);
    lesson.quickChecks.forEach((check, index) => {
      assert.equal(support.quick_check[index].statement_it, check.qIt, `${id} support statement ${index}`);
      assert.equal(support.quick_check[index].answer, check.a, `${id} support answer ${index}`);
      assert.equal(support.quick_check[index].explanation_ar, check.explainAr, `${id} support explanation ${index}`);
    });
  }
});
