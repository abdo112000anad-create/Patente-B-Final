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

function jsonResponse(data, {status = 200, contentType = 'application/json; charset=utf-8'} = {}) {
  return new Response(JSON.stringify(data), {status, headers: {'content-type': contentType}});
}

test('cloud transport failures, timeouts, and unusable text responses return only a gatekeeper-approved local answer', async () => {
  const {createLegalAssistantService, findLocalLegalAnswer} = await load();
  const localRecord = findLocalLegalAnswer(matchingQuestion);
  assert.ok(localRecord);
  const failures = [
    {name: 'network failure', fetchImpl: async () => { throw new Error('private transport detail'); }},
    {name: 'provider HTTP failure', fetchImpl: async () => new Response('busy', {status: 503, headers: {'content-type': 'text/plain'}})},
    {name: 'malformed cloud payload', fetchImpl: async () => new Response('not-json', {headers: {'content-type': 'application/json'}})},
    {name: 'empty cloud answer', fetchImpl: async () => jsonResponse({choices: [{message: {content: '  '}}]})},
    {name: 'timeout', fetchImpl: () => new Promise(() => {}), timeoutMs: 15}
  ];

  for (const failure of failures) {
    const service = createLegalAssistantService(failure);
    const result = await service.askLegalAssistant(matchingQuestion);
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

test('a successful cloud answer is returned unchanged and never appended to a local answer', async () => {
  const {createLegalAssistantService, findLocalLegalAnswer} = await load();
  const localRecord = findLocalLegalAnswer(matchingQuestion);
  assert.ok(localRecord);
  const cloudAnswer = 'إجابة سحابية ناجحة فقط.';
  let calls = 0;
  const service = createLegalAssistantService({fetchImpl: async () => { calls++; return jsonResponse({choices: [{message: {content: cloudAnswer}}]}); }});
  const result = await service.askLegalAssistant(matchingQuestion);
  assert.equal(calls, 1);
  assert.equal(result.kind, 'ai');
  assert.equal(result.answer, cloudAnswer);
  assert.notEqual(result.answer, localRecord.answer_ar);
  assert.equal(result.recordId, undefined);
  assert.equal(result.provider, 'Pollinations Free API Classic');
});

test('cloud failure with no suitable local match gives a clear unavailable message and does not invent an answer', async () => {
  const {createLegalAssistantService, findLocalLegalAnswer} = await load();
  const question = 'كم سعر سيارة مستعملة؟';
  assert.equal(findLocalLegalAnswer(question), null);
  const service = createLegalAssistantService({fetchImpl: async () => { throw new Error('offline'); }});
  const result = await service.askLegalAssistant(question);
  assert.equal(result.kind, 'unavailable');
  assert.match(result.answer, /تعذر الحصول على إجابة سحابية الآن/u);
  assert.match(result.answer, /لا توجد إجابة محلية موثقة مناسبة/u);
  assert.match(result.answer, /لن أخمّن/u);
  assert.doesNotMatch(result.answer, /offline/u);
  assert.deepEqual(result.sources, []);
  assert.equal(result.verified, false);
});
