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

test('a matched answer is emitted only from a gatekeeper-approved local record', async () => {
  const {assistantModule: {createLegalAssistantService}, searchModule: {findLocalLegalAnswer}} = await loadModules();
  const question = 'ما الحد الأقصى للسرعة على الطريق السريع؟';
  assert.ok(findLocalLegalAnswer(question));
  const result = await createLegalAssistantService().askLegalAssistant(question);
  assert.equal(result.kind, 'local');
  assert.equal(result.recordId, 1);
  assert.equal(result.provider, 'Local Knowledge Base');
  assert.equal(result.verified, false);
});

test('context-mismatched or unrelated questions are not answered by a neighboring record', async () => {
  const {assistantModule: {createLegalAssistantService, OUT_OF_SCOPE_MESSAGE}} = await loadModules();
  const service = createLegalAssistantService();
  const unrelated = await service.askLegalAssistant('كم سعر سيارة مستعملة؟');
  assert.equal(unrelated.answer, OUT_OF_SCOPE_MESSAGE);
  const contrast = await service.askLegalAssistant('Non spiegare le parti della strada');
  assert.equal(contrast.answer, OUT_OF_SCOPE_MESSAGE);
});
