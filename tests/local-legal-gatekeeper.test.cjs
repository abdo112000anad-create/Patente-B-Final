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

function apiResponse(content = 'Risposta cloud didattica.') {
  return new Response(JSON.stringify({choices: [{message: {content}}]}), {status: 200, headers: {'content-type': 'application/json; charset=utf-8'}});
}

test('strict content gate accepts the stored bilingual records only when citations match their references', async () => {
  const {gateModule: {StrictLegalGatekeeper}, searchModule: {LOCAL_LEGAL_DATABASE}} = await loadModules();
  const gate = new StrictLegalGatekeeper();
  for (const record of LOCAL_LEGAL_DATABASE) {
    assert.equal(gate.enforceLegalIntegrity(record.question_ar, record).ok, true);
    assert.equal(gate.enforceLegalIntegrity(record.question_it, record).ok, true);
  }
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

test('active assistant always sends valid questions to cloud, with no local gatekeeper consent branch', async () => {
  const {searchModule: {findLocalLegalAnswer}, assistantModule: {createLegalAssistantService}} = await loadModules();
  const calls = [];
  const service = createLegalAssistantService({fetchImpl: async (url, init) => { calls.push({url, init}); return apiResponse(); }});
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
    assert.match(response.answer, /Risposta cloud/u);
  }
  assert.equal(calls.length, questions.length);
  assert.ok(calls.every(call => call.url === 'https://text.pollinations.ai/openai' && call.init.method === 'POST'));
  for (let index = 0; index < calls.length; index++) {
    const payload = JSON.parse(calls[index].init.body);
    assert.ok(payload.messages[1].content.includes(questions[index]));
    assert.equal(Object.keys(calls[index].init.headers).some(key => key.toLowerCase() === 'authorization'), false);
  }
});
