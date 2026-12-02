'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

async function load() {
  const [{createLegalAssistantService}, {findLocalLegalAnswer}] = await Promise.all([
    import('../src/legal-assistant.mjs'),
    import('../src/local-legal-search.mjs')
  ]);
  return {createLegalAssistantService, findLocalLegalAnswer};
}

const matchingQuestion = 'ما الحد الأقصى للسرعة على الطريق السريع؟';
function textResponse(text = 'إجابة سحابية تعليمية.', {status = 200, contentType = 'text/plain; charset=utf-8'} = {}) {
  return new Response(text, {status, headers: {'content-type': contentType}});
}

test('network failures and timeouts use only a matching gatekeeper-approved local answer', async () => {
  const {createLegalAssistantService, findLocalLegalAnswer} = await load();
  const localRecord = findLocalLegalAnswer(matchingQuestion);
  assert.ok(localRecord);
  const failures = [
    {name: 'network failure', fetchImpl: async () => { throw new Error('private transport detail'); }},
    {name: 'provider timeout', providerTimeoutMs: 10, fetchImpl: (_url, init) => new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted')), {once: true}))}
  ];

  for (const failure of failures) {
    const result = await createLegalAssistantService(failure).askLegalAssistant(matchingQuestion);
    assert.equal(result.kind, 'local', failure.name);
    assert.equal(result.answer, localRecord.answer_ar, failure.name);
    assert.equal(result.recordId, localRecord.id, failure.name);
    assert.equal(result.verified, false, failure.name);
    assert.equal(result.provider, 'Bundled local legal reference', failure.name);
    assert.ok(result.sources.length > 0, failure.name);
    assert.ok(result.sources.every(source => source.bundled === true && /^https:\/\/(?:www\.normattiva\.it|aci\.gov\.it)\//u.test(source.url)), failure.name);
    assert.doesNotMatch(result.answer, /private transport detail/u, failure.name);
  }
});

test('an HTTP 503 response does not fall back to a matching local record', async () => {
  const {createLegalAssistantService, findLocalLegalAnswer} = await load();
  assert.ok(findLocalLegalAnswer(matchingQuestion));
  const result = await createLegalAssistantService({
    fetchImpl: async () => textResponse('busy', {status: 503})
  }).askLegalAssistant(matchingQuestion);
  assert.equal(result.kind, 'unavailable');
  assert.match(result.answer, /لا توجد إجابة محلية موثقة مناسبة/u);
  assert.equal(result.provider, undefined);
});

test('a transport failure with no suitable local record returns unavailable without guessing', async () => {
  const {createLegalAssistantService, findLocalLegalAnswer} = await load();
  const question = 'كم سعر سيارة مستعملة؟';
  assert.equal(findLocalLegalAnswer(question), null);
  const result = await createLegalAssistantService({
    fetchImpl: async () => { throw new Error('private transport detail'); }
  }).askLegalAssistant(question);
  assert.equal(result.kind, 'unavailable');
  assert.match(result.answer, /لا توجد إجابة محلية موثقة مناسبة/u);
  assert.match(result.answer, /لن أخمّن/u);
  assert.equal(result.verified, false);
  assert.deepEqual(result.sources, []);
  assert.doesNotMatch(result.answer, /private transport detail/u);
});
