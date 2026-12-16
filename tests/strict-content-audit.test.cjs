'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {auditProjectData} = require('../scripts/strict-content-audit.cjs');

const root = path.join(__dirname, '..');
function loadData() {
  return {
    questionBank: JSON.parse(fs.readFileSync(path.join(root, 'data/questions.json'), 'utf8')),
    course: JSON.parse(fs.readFileSync(path.join(root, 'data/lessons.json'), 'utf8')),
    support: JSON.parse(fs.readFileSync(path.join(root, 'data/lesson-support.json'), 'utf8'))
  };
}
function cloneData() {
  return structuredClone(loadData());
}

test('strict content audit passes all 55 lessons, their support records, and the question bank', () => {
  const result = auditProjectData(loadData());
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, [
    'question bank: Arabic translations have not been reviewed by a human; structural checks do not establish semantic translation accuracy.'
  ]);
  assert.deepEqual(result.summary, {
    questionBankQuestions: 7020,
    questionBankTopics: 25,
    modules: 11,
    lessons: 55,
    supportRecords: 55
  });
});

test('strict content audit rejects a topic ending at an incomplete Italian preposition', () => {
  const data = cloneData();
  data.questionBank.questions[0].topic = 'Categoria di';
  const result = auditProjectData(data);
  assert.ok(result.errors.some(error => error.includes('question bank record 21810.topic: appears truncated at a trailing Italian preposition')));
});

test('strict content audit rejects bank_topics that do not exactly match the question bank', () => {
  const data = cloneData();
  const missingTopic = data.support.lessons['u1-l1'].bank_topics[0];
  for (const lesson of Object.values(data.support.lessons)) {
    lesson.bank_topics = lesson.bank_topics.map(topic => topic === missingTopic ? 'Categoria non presente' : topic);
  }
  const result = auditProjectData(data);
  assert.ok(result.errors.some(error => error.includes('lesson support u1-l1.bank_topics: topic is not present in the question bank')));
  assert.ok(result.errors.some(error => error.includes('question bank topic is not mapped to lesson support')));
});

test('restored bank topics have verified question and support-reference counts', () => {
  const {questionBank, support} = loadData();
  const expected = [
    ['Comportamenti per prevenire incidenti stradali; comportamento in caso di incidente stradale; peculiarità della guida di motocicli', 126, 8],
    ['Norme sulla circol. dei veicoli; pos. dei veicoli sulla carreggiata; cambio di direz. di corsia (svolta); comp. in presenza di funerali, cortei, convogli militari; comp. agli incroci; norme di prec.; obblighi verso veicoli di Polizia e di emergenza; rischi legati a manovra e a guida dei diversi tipi di veicolo e relativo campo visivo del cond.', 374, 3],
    ['Patenti di guida; documenti di circolazione del veicolo; obbligo verso funzionari ed agenti; sistema sanzionatorio; patente a punti; uso di lenti e di altri apparecchi', 208, 3]
  ];
  for (const [topic, questionCount, supportCount] of expected) {
    assert.equal(questionBank.questions.filter(question => question.topic === topic).length, questionCount);
    assert.equal(Object.values(support.lessons).filter(lesson => lesson.bank_topics.includes(topic)).length, supportCount);
  }
});

test('STOP explanations cite ACI arts. 145(4–5) and 40(5) in Italian and Arabic', () => {
  const {course, support} = loadData();
  const signs = course.modules.find(module => module.module_id === 'signs');
  const priority = course.modules.find(module => module.module_id === 'priority-intersections');
  for (const quiz of [signs.quiz[1], priority.quiz[2]]) {
    assert.match(quiz.explanation_it, /artt?\. 145, commi 4–5/iu);
    assert.match(quiz.explanation_it, /40, comma 5/iu);
    assert.match(quiz.explanation_ar, /المادة 145، الفقرتان 4 و5/u);
    assert.match(quiz.explanation_ar, /المادة 40، الفقرة 5/u);
    assert.doesNotMatch(`${quiz.explanation_it} ${quiz.explanation_ar}`, /articolo 84|المادة 84/iu);
  }
  for (const module of [signs, priority]) {
    assert.ok(module.sources.some(source => source.url.endsWith('/art-145/')));
    assert.ok(module.sources.some(source => source.url.endsWith('/art-40/')));
    const dprSource = module.sources.find(source => source.url.includes('gazzettaufficiale.it'));
    if (dprSource) assert.doesNotMatch(dprSource.legal_reference, /105[–-]107/u);
  }
  assert.doesNotMatch(priority.caveats_it.join(' '), /105[–-]107/u);
  for (const lessonId of ['u2-l1', 'u2-l3']) {
    assert.ok(support.lessons[lessonId].sources.some(source => source.url.endsWith('/art-145/')));
    assert.ok(support.lessons[lessonId].sources.some(source => source.url.endsWith('/art-40/')));
  }
  for (const lessonId of ['u4-l1', 'u4-l2', 'u4-l3', 'u4-l4']) {
    const dprSource = support.lessons[lessonId].sources.find(source => source.url.includes('gazzettaufficiale.it'));
    assert.ok(dprSource);
    assert.doesNotMatch(dprSource.legal_reference, /105[–-]107/u);
  }
});
