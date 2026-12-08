'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

async function load() {
  const [{createLegalAssistantService, OUT_OF_SCOPE_MESSAGE}, {findLocalLegalAnswer, LOCAL_LEGAL_DATABASE}] = await Promise.all([
    import('../src/legal-assistant.mjs'),
    import('../src/local-legal-search.mjs')
  ]);
  return {createLegalAssistantService, OUT_OF_SCOPE_MESSAGE, findLocalLegalAnswer, LOCAL_LEGAL_DATABASE};
}

const matchingQuestion = 'ما الحد الأقصى للسرعة على الطريق السريع؟';
const roadPartsQuestion = 'اريد شرح اجزاء الطريق';

test('Arabic and Italian questions use a matching bundled record without any fallback provider', async () => {
  const {createLegalAssistantService, findLocalLegalAnswer} = await load();
  const localRecord = findLocalLegalAnswer(matchingQuestion);
  assert.ok(localRecord);
  const result = await createLegalAssistantService().askLegalAssistant(matchingQuestion);
  assert.equal(result.kind, 'local');
  assert.equal(result.recordId, localRecord.id);
  assert.equal(result.provider, 'Local Knowledge Base');
  assert.equal(result.verified, false);
  assert.ok(result.sources.length > 0);
  assert.ok(result.sources.every(source => source.bundled === true && /^https:\/\/(?:www\.)?(?:normattiva\.it|aci\.gov\.it|aci\.it|gazzettaufficiale\.it|mit\.gov\.it)\//u.test(source.url)));
  const italian = await createLegalAssistantService().askLegalAssistant('Spiegami le parti della strada');
  assert.equal(italian.kind, 'local');
  assert.equal(italian.recordId, 3);
});

test('unmatched or semantically conflicting questions always receive the requested out-of-scope message', async () => {
  const {createLegalAssistantService, OUT_OF_SCOPE_MESSAGE, findLocalLegalAnswer} = await load();
  const service = createLegalAssistantService();
  for (const question of ['كم سعر سيارة مستعملة؟', 'هل لا توجد أجزاء الطريق؟', 'Non spiegare le parti della strada', 'أجزاء الطريق أم أجزاء السيارة؟']) {
    assert.equal(findLocalLegalAnswer(question), null, question);
    const result = await service.askLegalAssistant(question);
    assert.equal(result.kind, 'unavailable', question);
    assert.equal(result.answer, OUT_OF_SCOPE_MESSAGE, question);
    assert.deepEqual(result.sources, [], question);
  }
});

test('invalid, cancelled, and non-text requests do not trigger searches or external services', async () => {
  const {createLegalAssistantService} = await load();
  const service = createLegalAssistantService();
  assert.equal((await service.askLegalAssistant('')).kind, 'invalid');
  const controller = new AbortController();
  controller.abort();
  assert.equal((await service.askLegalAssistant(roadPartsQuestion, {signal: controller.signal})).kind, 'cancelled');
  const media = await service.askLegalAssistant('حلّل الصورة', {attachments: [{name: 'road.png', type: 'image/png', size: 1}]});
  assert.equal(media.kind, 'unavailable');
  assert.match(media.answer, /الأسئلة النصية فقط/u);
});

test('all 36 database entries remain present in the local service', async () => {
  const {LOCAL_LEGAL_DATABASE} = await load();
  assert.equal(LOCAL_LEGAL_DATABASE.length, 36);
});
