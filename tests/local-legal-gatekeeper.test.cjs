'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

async function loadModules() {
  const [gateModule, searchModule, assistantModule] = await Promise.all([
    import('../src/local-legal-gatekeeper.mjs'),
    import('../src/local-legal-search.mjs'),
    import('../src/legal-assistant.mjs')
  ]);
  return {gateModule, searchModule, assistantModule};
}

test('strict content gate accepts the stored bilingual records only when citations match their references', async () => {
  const {gateModule: {StrictLegalGatekeeper}, searchModule: {LOCAL_LEGAL_DATABASE}} = await loadModules();
  const gate = new StrictLegalGatekeeper();
  for (const record of LOCAL_LEGAL_DATABASE) {
    assert.equal(gate.enforceLegalIntegrity(record.question_ar, record).ok, true);
    assert.equal(gate.enforceLegalIntegrity(record.question_it, record).ok, true);
  }
  const historic = LOCAL_LEGAL_DATABASE.find(record => record.id === 36);
  const alteredHistoricSource = {...historic, sources: historic.sources.map(source => ({...source, url: 'https://example.com/guide'}))};
  assert.equal(gate.enforceLegalIntegrity(historic.question_ar, alteredHistoricSource).reason, 'missing-or-conflicting-source-reference');
  const speed = LOCAL_LEGAL_DATABASE[0];
  assert.equal(gate.enforceLegalIntegrity('speed autostrada', null).reason, 'no-record');
  const missingItalian = {...speed, answer_it: speed.answer_it.replace(/art\.\s*\d+/giu, 'norma')};
  assert.equal(gate.enforceLegalIntegrity('speed autostrada', missingItalian).reason, 'missing-italian-legal-reference');
  const wrongArabic = {...speed, answer_ar: speed.answer_ar.replace(/المادة\s*142/u, 'المادة 145')};
  assert.equal(gate.enforceLegalIntegrity('speed autostrada', wrongArabic).reason, 'arabic-legal-reference-mismatch');
});

test('strict content gate rejects truncated or visibly corrupted bilingual text', async () => {
  const {gateModule: {StrictLegalGatekeeper}, searchModule: {LOCAL_LEGAL_DATABASE}} = await loadModules();
  const gate = new StrictLegalGatekeeper();
  const speed = LOCAL_LEGAL_DATABASE[0];
  assert.equal(gate.enforceLegalIntegrity('speed autostrada', {...speed, question_ar: 'سرعة'}).reason, 'linguistic-integrity-failure');
  assert.equal(gate.enforceLegalIntegrity('speed autostrada', {...speed, answer_it: 'La velocitÃ  normale è 130 (art. 142, art. 117).'}).reason, 'linguistic-integrity-failure');
  assert.equal(gate.enforceLegalIntegrity('speed autostrada', {...speed, answer_ar: 'The general limit is 130 km/h (المادة 142، المادة 117).'}).reason, 'language-script-mismatch');
});

test('active assistant calls Pollinations directly for valid questions; local references are not auto-substituted', async () => {
  const {searchModule: {findLocalLegalAnswer}, assistantModule: {createLegalAssistantService, LIMITED_KNOWLEDGE_WARNING}} = await loadModules();
  const requests = [];
  let modelCalls = 0;
  const service = createLegalAssistantService({
    fetchImpl: async url => {
      requests.push(String(url));
      return new Response('Risposta Pollinations didattica.', {headers: {'content-type': 'text/plain; charset=utf-8'}});
    },
    firebaseAIModelProvider: async () => { modelCalls++; throw new Error('text must not use Firebase AI'); }
  });
  const questions = [
    'ما الحد الأقصى للسرعة على الطريق السريع مع رسوم الطريق؟',
    'ما الحد الأقصى للسرعة على الطريق السريع عند إغلاق الطريق؟',
    'Qual è il limite di velocità in autostrada e il pedaggio?',
    'Qual è il limite di velocità in autostrada quando l’autostrada è chiusa?'
  ];
  for (const question of questions) {
    assert.ok(findLocalLegalAnswer(question), `test setup must include a similar local reference: ${question}`);
    const response = await service.askLegalAssistant(question);
    assert.equal(response.kind, 'ai', question);
    assert.equal(response.recordId, undefined);
    assert.equal(response.verified, false);
    assert.equal(response.answer, `${LIMITED_KNOWLEDGE_WARNING}\nRisposta Pollinations didattica.`);
    assert.equal(response.provider, 'Pollinations.ai Free API Classic');
  }
  assert.equal(requests.length, questions.length);
  assert.equal(modelCalls, 0);
  for (let index = 0; index < requests.length; index++) {
    assert.ok(decodeURIComponent(new URL(requests[index]).pathname).includes(questions[index]));
  }
});
