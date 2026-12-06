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
    questionBank: JSON.parse(fs.readFileSync(path.join(root, 'data/questions.json'), 'utf8')),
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
  assert.deepEqual(result.warnings, [
    'question bank: Arabic translations have not been reviewed by a human; structural checks do not establish semantic translation accuracy.'
  ]);
  assert.deepEqual(result.summary, {
    databaseRecords: 36,
    questionBankQuestions: 7020,
    questionBankTopics: 25,
    modules: 11,
    lessons: 50,
    supportRecords: 50
  });
});

test('strict content audit rejects missing legal citations and required question/answer punctuation', () => {
  const data = cloneData();
  data.database[0].answer_it = 'Risposta didattica senza citazione.';
  data.database[0].answer_ar = 'إجابة تعليمية بلا إحالة';
  data.database[0].question_ar = 'سؤال بلا علامة ترقيم';
  const result = auditProjectData(data);
  assert.ok(result.errors.some(error => error.includes('database record 1.answer_it: missing official Art. citation')));
  assert.ok(result.errors.some(error => error.includes('database record 1.answer_ar: missing المادة citation')));
  assert.ok(result.errors.some(error => error.includes('database record 1.question_ar: must end with an Arabic or standard question mark')));
  assert.ok(result.errors.some(error => error.includes('database record 1.answer_ar: must end with a period')));
  const packageScripts = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).scripts;
  assert.match(packageScripts.test, /npm run audit/u);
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
    ['Comportamenti per prevenire incidenti stradali; comportamento in caso di incidente stradale; peculiarità della guida di motocicli', 126, 7],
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

test('strict content audit recognizes Arabic article citations joined to the preposition lam', () => {
  const data = cloneData();
  const record = data.database.find(item => item.id === 17);
  record.answer_ar = 'وفقًا للمادة 2054، يلتزم السائق بالتعويض.';

  const result = auditProjectData(data);
  assert.ok(!result.errors.some(error => error.includes('database record 17.answer_ar: missing المادة citation')));
  assert.ok(!result.errors.some(error => error.includes('database record 17.answer_ar: المادة 2054 has no matching source')));
});

test('strict content audit permits the exact official MIT historical guidance source without inventing an Art. citation', () => {
  const data = cloneData();
  const historical = data.database.find(item => item.id === 36);
  assert.equal(historical.researchStatus, 'verified_historical_guidance_only');
  assert.match(historical.sources[0].url, /mit\.gov\.it/u);
  assert.doesNotMatch(historical.answer_it, /\bArt\./u);
  assert.doesNotMatch(historical.answer_ar, /المادة\s*\d/u);
  assert.deepEqual(auditProjectData(data).errors, []);

  const unapproved = cloneData();
  unapproved.database.find(item => item.id === 36).sources[0].url = 'https://example.com/mit-copy';
  const rejected = auditProjectData(unapproved);
  assert.ok(rejected.errors.some(error => error.includes('database record 36.answer_it: missing official Art. citation')));
  assert.ok(rejected.errors.some(error => error.includes('database record 36.sources[0].reference: missing Art. number')));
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
