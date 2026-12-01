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
const workerEndpoint = 'https://patente-b-test.workers.dev';
const workerAuthProvider = async () => ({Authorization: 'Bearer test.firebase.id-token'});

function jsonResponse(data, {status = 200, contentType = 'application/json; charset=utf-8'} = {}) {
  return new Response(JSON.stringify(data), {status, headers: {'content-type': contentType}});
}

function failedGemini() {
  return async () => { throw new Error('Gemini unavailable in test'); };
}

test('Worker network, HTTP, malformed, empty and timeout failures return only a gatekeeper-approved local answer', async () => {
  const {createLegalAssistantService, findLocalLegalAnswer} = await load();
  const localRecord = findLocalLegalAnswer(matchingQuestion);
  assert.ok(localRecord);
  const failures = [
    {name: 'network failure', fetchImpl: async () => { throw new Error('private transport detail'); }},
    {name: 'provider HTTP failure', fetchImpl: async () => new Response('busy', {status: 503, headers: {'content-type': 'text/plain'}})},
    {name: 'malformed Worker payload', fetchImpl: async () => new Response('not-json', {headers: {'content-type': 'application/json'}})},
    {name: 'empty Worker answer', fetchImpl: async () => jsonResponse({answer: '  ', provider: 'Groq API'})},
    {name: 'timeout', fetchImpl: () => new Promise(() => {}), providerTimeoutMs: 15}
  ];

  for (const failure of failures) {
    const service = createLegalAssistantService({
      ...failure,
      workerEndpoint,
      workerAuthProvider,
      firebaseAIModelProvider: failedGemini()
    });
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

test('a successful Gemini text answer wins before Worker and is not merged with the local record', async () => {
  const {createLegalAssistantService, findLocalLegalAnswer} = await load();
  const localRecord = findLocalLegalAnswer(matchingQuestion);
  assert.ok(localRecord);
  const cloudAnswer = 'إجابة Gemini تجريبية فقط.';
  let workerCalls = 0;
  let geminiCalls = 0;
  const service = createLegalAssistantService({
    firebaseAIModelProvider: async () => ({generateContent: async () => {
      geminiCalls++;
      return {response: {text: () => cloudAnswer}};
    }}),
    workerEndpoint,
    workerAuthProvider,
    fetchImpl: async () => { workerCalls++; throw new Error('Worker must not be called after Gemini success'); }
  });
  const result = await service.askLegalAssistant(matchingQuestion);
  assert.equal(geminiCalls, 1);
  assert.equal(workerCalls, 0);
  assert.equal(result.kind, 'ai');
  assert.equal(result.answer, cloudAnswer);
  assert.notEqual(result.answer, localRecord.answer_ar);
  assert.equal(result.recordId, undefined);
  assert.equal(result.provider, 'Firebase AI Logic — gemini-3.8-flash');
});

test('cloud chain failure with no suitable local match gives an unavailable message without inventing an answer', async () => {
  const {createLegalAssistantService, findLocalLegalAnswer} = await load();
  const question = 'كم سعر سيارة مستعملة؟';
  assert.equal(findLocalLegalAnswer(question), null);
  const service = createLegalAssistantService({
    firebaseAIModelProvider: failedGemini(),
    workerEndpoint,
    workerAuthProvider,
    fetchImpl: async () => { throw new Error('private Worker outage'); }
  });
  const result = await service.askLegalAssistant(question);
  assert.equal(result.kind, 'unavailable');
  assert.match(result.answer, /تعذر الحصول على إجابة سحابية الآن/u);
  assert.match(result.answer, /لا توجد إجابة محلية موثقة مناسبة/u);
  assert.match(result.answer, /لن أخمّن/u);
  assert.doesNotMatch(result.answer, /private Worker outage/u);
  assert.deepEqual(result.sources, []);
  assert.equal(result.verified, false);
});
