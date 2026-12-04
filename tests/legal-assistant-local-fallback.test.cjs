'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

async function load() {
  const [{createLegalAssistantService, LIMITED_KNOWLEDGE_WARNING}, {findLocalLegalAnswer}] = await Promise.all([
    import('../src/legal-assistant.mjs'),
    import('../src/local-legal-search.mjs')
  ]);
  return {createLegalAssistantService, findLocalLegalAnswer, LIMITED_KNOWLEDGE_WARNING};
}

const matchingQuestion = 'ما الحد الأقصى للسرعة على الطريق السريع؟';
const roadPartsQuestion = 'اريد شرح اجزاء الطريق';
function textResponse(text = 'إجابة سحابية تعليمية.', {status = 200, contentType = 'text/plain; charset=utf-8'} = {}) {
  return new Response(text, {status, headers: {'content-type': contentType}});
}

test('network failures and timeouts use only a matching gatekeeper-approved local answer', async () => {
  const {createLegalAssistantService, findLocalLegalAnswer, LIMITED_KNOWLEDGE_WARNING} = await load();
  const localRecord = findLocalLegalAnswer(matchingQuestion);
  assert.ok(localRecord);
  const failures = [
    {name: 'network failure', fetchImpl: async () => { throw new Error('private transport detail'); }},
    {name: 'provider timeout', providerTimeoutMs: 10, fetchImpl: (_url, init) => new Promise((resolve, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted')), {once: true}))}
  ];

  for (const failure of failures) {
    const result = await createLegalAssistantService(failure).askLegalAssistant(matchingQuestion);
    assert.equal(result.kind, 'local', failure.name);
    assert.equal(result.answer, `${LIMITED_KNOWLEDGE_WARNING}\n${localRecord.answer_ar}`, failure.name);
    assert.equal(result.recordId, localRecord.id, failure.name);
    assert.equal(result.verified, false, failure.name);
    assert.equal(result.provider, 'Bundled local legal reference', failure.name);
    assert.ok(result.sources.length > 0, failure.name);
    assert.ok(result.sources.every(source => source.bundled === true && /^https:\/\/(?:www\.normattiva\.it|aci\.gov\.it)\//u.test(source.url)), failure.name);
    assert.doesNotMatch(result.answer, /private transport detail/u, failure.name);
  }
});

test('all text-provider failures may use a matching gatekeeper-approved local record', async () => {
  const {createLegalAssistantService, findLocalLegalAnswer} = await load();
  const local = findLocalLegalAnswer(roadPartsQuestion);
  assert.ok(local);
  const failures = [
    ['HTTP 503', async () => textResponse('busy', {status: 503})],
    ['invalid content type', async () => textResponse('<html>', {contentType: 'text/html'})],
    ['invalid empty response', async () => textResponse('   ')],
    ['oversized response', async () => textResponse('x'.repeat(49_000))],
    ['network rejection', async () => { throw new TypeError('offline'); }]
  ];
  for (const [name, fetchImpl] of failures) {
    const result = await createLegalAssistantService({fetchImpl}).askLegalAssistant(roadPartsQuestion);
    assert.equal(result.kind, 'local', name);
    assert.equal(result.recordId, local.id, name);
    assert.match(result.answer, /banchina.*carreggiata.*corsia.*marciapiede/u, name);
  }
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


test('road-parts matching is narrow, bilingual, and rejects unrelated or negated questions', async () => {
  const {createLegalAssistantService, findLocalLegalAnswer} = await load();
  for (const q of ['اريد شرح اجزاء الطريق', 'أريد شرح أجزاء الطريق', 'ما مكونات الطريق؟', 'Spiegami le parti della strada', 'Che cosa sono carreggiata e corsia sulla strada?']) assert.equal(findLocalLegalAnswer(q)?.id, 3, q);
  for (const q of ['كم سعر سيارة مستعملة؟', 'هل لا توجد أجزاء الطريق؟', 'Non spiegare le parti della strada', 'أجزاء الطريق أم أجزاء السيارة؟']) {
    const result = await createLegalAssistantService({fetchImpl: async () => { throw new Error('offline'); }}).askLegalAssistant(q);
    assert.equal(result.kind, 'unavailable', q);
    assert.match(result.answer, /لن أخمّن/u, q);
  }
  const result = await createLegalAssistantService({fetchImpl: async () => { throw new Error('offline'); }}).askLegalAssistant('اريد شرح اجزاء الطريق');
  assert.equal(result.kind, 'local'); assert.equal(result.recordId, 3);
  assert.match(result.sources[0].url, /^https:\/\/aci\.gov\.it\/codice-della-strada\/art-3\/$/u);
});

test('cloud success takes precedence; cancellation, invalid input and media quota stay separate', async () => {
  const {createLegalAssistantService, LIMITED_KNOWLEDGE_WARNING} = await load();
  const cloud = await createLegalAssistantService({fetchImpl: async () => textResponse('Cloud response.')}).askLegalAssistant('اريد شرح اجزاء الطريق');
  assert.equal(cloud.kind, 'ai'); assert.equal(cloud.answer, `${LIMITED_KNOWLEDGE_WARNING}\nCloud response.`);
  const controller = new AbortController(); controller.abort();
  const cancelled = await createLegalAssistantService({fetchImpl: async () => { throw new Error('must not call'); }}).askLegalAssistant('اريد شرح اجزاء الطريق', {signal: controller.signal});
  assert.equal(cancelled.kind, 'cancelled');
  const invalid = await createLegalAssistantService({fetchImpl: async () => { throw new Error('must not call'); }}).askLegalAssistant('');
  assert.equal(invalid.kind, 'invalid');
  let mediaCalls = 0;
  const media = await createLegalAssistantService({quotaProvider: {checkAndUpdateQuota: async (_u, type) => { if (type === 'media') mediaCalls++; return {allowed:false}; }}}).askLegalAssistant('', {attachments:[{name:'x.png',type:'image/png',size:1}]});
  assert.equal(media.kind, 'quota-exceeded'); assert.equal(mediaCalls, 1);
});
