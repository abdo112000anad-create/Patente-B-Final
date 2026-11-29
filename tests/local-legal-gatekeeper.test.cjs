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

test('strict gate accepts the stored, source-matched bilingual legal records', async () => {
  const {gateModule: {StrictLegalGatekeeper}, searchModule: {LOCAL_LEGAL_DATABASE}} = await loadModules();
  const gate = new StrictLegalGatekeeper();
  const validQuestions = [
    ['ما الحد الأقصى العام للسرعة على الطريق السريع؟', LOCAL_LEGAL_DATABASE[0]],
    ['Qual è il limite massimo generale di velocità in autostrada?', LOCAL_LEGAL_DATABASE[0]],
    ['لمن يجب إعطاء الأفضلية عند التقاطعات؟', LOCAL_LEGAL_DATABASE[1]],
    ['A chi bisogna dare la precedenza agli incroci?', LOCAL_LEGAL_DATABASE[1]]
  ];
  for (const [query, record] of validQuestions) {
    const result = gate.enforceLegalIntegrity(query, record);
    assert.equal(result.ok, true, `${query}: ${result.reason ?? 'unexpected rejection'}`);
    assert.equal(result.record, record);
  }
});

test('strict gate rejects absent records and missing or mismatched legal article references', async () => {
  const {gateModule: {StrictLegalGatekeeper}, searchModule: {LOCAL_LEGAL_DATABASE}} = await loadModules();
  const gate = new StrictLegalGatekeeper();
  const speed = LOCAL_LEGAL_DATABASE[0];
  assert.equal(gate.enforceLegalIntegrity('speed autostrada', null).reason, 'no-record');

  const noItalianCitation = {...speed, answer_it: speed.answer_it.replace(/\bart\.\s*\d+\b/giu, 'norma')};
  assert.equal(gate.enforceLegalIntegrity('speed autostrada', noItalianCitation).reason,
    'missing-italian-legal-reference');

  const noArabicCitation = {...speed, answer_ar: speed.answer_ar.replace(/المادة\s*\d+/gu, 'القانون')};
  assert.equal(gate.enforceLegalIntegrity('speed autostrada', noArabicCitation).reason,
    'missing-arabic-legal-reference');

  const wrongItalianCitation = {...speed, answer_it: speed.answer_it.replace(/art\.\s*142/iu, 'art. 145')};
  assert.equal(gate.enforceLegalIntegrity('speed autostrada', wrongItalianCitation).reason,
    'italian-legal-reference-mismatch');

  const wrongArabicCitation = {...speed, answer_ar: speed.answer_ar.replace(/المادة\s*142/u, 'المادة 145')};
  assert.equal(gate.enforceLegalIntegrity('speed autostrada', wrongArabicCitation).reason,
    'arabic-legal-reference-mismatch');

  const conflictingSource = {...speed, sources: speed.sources.map(source => ({
    ...source,
    reference: source.reference.replace(/142/u, '145')
  }))};
  assert.equal(gate.enforceLegalIntegrity('speed autostrada', conflictingSource).reason,
    'italian-legal-reference-mismatch');

  const missingSecondaryReference = {...speed, answer_it: speed.answer_it.replace(/\s+Nei primi tre anni[\s\S]*$/u, '')};
  assert.equal(gate.enforceLegalIntegrity('speed autostrada', missingSecondaryReference).reason,
    'italian-legal-reference-mismatch');
});

test('strict gate rejects truncated or visibly corrupted bilingual text', async () => {
  const {gateModule: {StrictLegalGatekeeper}, searchModule: {LOCAL_LEGAL_DATABASE}} = await loadModules();
  const gate = new StrictLegalGatekeeper();
  const speed = LOCAL_LEGAL_DATABASE[0];

  const truncated = {...speed, question_ar: 'سرعة'};
  assert.equal(gate.enforceLegalIntegrity('speed autostrada', truncated).reason,
    'linguistic-integrity-failure');

  const corrupted = {...speed, answer_it: 'La velocitÃ  normale è 130 (art. 142, art. 117).'};
  assert.equal(gate.enforceLegalIntegrity('speed autostrada', corrupted).reason,
    'linguistic-integrity-failure');

  const wrongScript = {...speed, answer_ar: 'The general limit is 130 km/h (المادة 142، المادة 117).'};
  assert.equal(gate.enforceLegalIntegrity('speed autostrada', wrongScript).reason,
    'language-script-mismatch');
});

test('strict gate rejects Italian and English text in the Arabic answer even with a full Arabic citation', async () => {
  const {gateModule: {StrictLegalGatekeeper}, searchModule: {LOCAL_LEGAL_DATABASE}} = await loadModules();
  const gate = new StrictLegalGatekeeper();
  const speed = LOCAL_LEGAL_DATABASE[0];
  const foreignAnswers = [
    'The general speed limit is 130 km/h (المادة 142 من قانون المرور، المادة 117).',
    'Il limite generale è 130 km/h (المادة 142 من قانون المرور، المادة 117).',
    'Road: المادة 142 من قانون المرور، المادة 117.'
  ];

  for (const answer_ar of foreignAnswers) {
    const result = gate.enforceLegalIntegrity('ما الحد الأقصى العام للسرعة على الطريق السريع؟', {
      ...speed,
      answer_ar
    });
    assert.equal(result.ok, false, answer_ar);
    assert.equal(result.reason, 'language-script-mismatch', answer_ar);
  }
});

test('active assistant withholds fee and road-closure questions until per-question cloud consent', async () => {
  const {searchModule: {findLocalLegalAnswer}, assistantModule: {createLegalAssistantService}} = await loadModules();
  const service = createLegalAssistantService();
  const conflictingQuestions = [
    'ما الحد الأقصى للسرعة على الطريق السريع مع رسوم الطريق؟',
    'ما الحد الأقصى للسرعة على الطريق السريع عند إغلاق الطريق؟',
    'Qual è il limite di velocità in autostrada e il pedaggio?',
    'Qual è il limite di velocità in autostrada quando l’autostrada è chiusa?'
  ];

  for (const query of conflictingQuestions) {
    assert.equal(findLocalLegalAnswer(query)?.id, 1,
      `test setup must produce the otherwise-matching speed record for: ${query}`);
    const response = await service.askLegalAssistant(query);
    assert.equal(response.kind, 'consent-required', query);
    assert.deepEqual(response.sources, []);
    assert.match(response.answer, /لم يُرسل السؤال/u);
  }
});

test('active assistant still answers valid Arabic and Italian queries after gatekeeping', async () => {
  const {searchModule: {LOCAL_LEGAL_DATABASE}, assistantModule: {createLegalAssistantService}} = await loadModules();
  const service = createLegalAssistantService();
  const expected = [
    ['ما الحد الأقصى العام للسرعة على الطريق السريع؟', 'ar', 1],
    ['Qual è il limite massimo generale di velocità in autostrada?', 'it', 1],
    ['لمن يجب إعطاء الأفضلية عند التقاطعات؟', 'ar', 2],
    ['A chi bisogna dare la precedenza agli incroci?', 'it', 2]
  ];
  for (const [query, language, recordId] of expected) {
    const response = await service.askLegalAssistant(query);
    assert.equal(response.kind, 'answer', query);
    assert.equal(response.recordId, recordId);
    const record = LOCAL_LEGAL_DATABASE.find(entry => entry.id === recordId);
    assert.equal(response.answer, language === 'ar' ? record.answer_ar : record.answer_it);
    assert.ok(response.sources.length > 0);
  }
});
