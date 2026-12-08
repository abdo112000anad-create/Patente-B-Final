'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

const read = file => fs.readFileSync(path.join(root, file), 'utf8');

async function load() {
  const [assistant, search] = await Promise.all([
    import('../src/legal-assistant.mjs'),
    import('../src/local-legal-search.mjs')
  ]);
  return {...assistant, ...search};
}

test('local assistant answers a matching Arabic and Italian question from the 36-record bundle', async () => {
  const {createLegalAssistantService, LOCAL_LEGAL_RECORD_COUNT} = await load();
  assert.equal(LOCAL_LEGAL_RECORD_COUNT, 36);
  const service = createLegalAssistantService();
  const arabic = await service.askLegalAssistant('ما الحد الأقصى للسرعة على الطريق السريع؟');
  const italian = await service.askLegalAssistant('Qual è il limite di velocità sull’autostrada?');
  assert.equal(arabic.kind, 'local');
  assert.equal(arabic.recordId, 1);
  assert.match(arabic.answer, /السرعة|130/u);
  assert.ok(arabic.sources.length > 0);
  assert.ok(arabic.sources.every(source => source.bundled === true));
  assert.equal(italian.kind, 'local');
  assert.equal(italian.recordId, 1);
  assert.match(italian.answer, /velocità|130/u);
});

test('out-of-scope questions return the exact requested Arabic fallback instead of guessing', async () => {
  const {createLegalAssistantService, OUT_OF_SCOPE_MESSAGE} = await load();
  const result = await createLegalAssistantService().askLegalAssistant('كم سعر سيارة مستعملة؟');
  assert.equal(result.kind, 'unavailable');
  assert.equal(result.answer, 'عذراً، هذا السؤال خارج نطاق قاعدة البيانات الحالية (36 موضوعاً). يرجى مراجعة المصادر الرسمية.');
  assert.equal(result.answer, OUT_OF_SCOPE_MESSAGE);
  assert.deepEqual(result.sources, []);
  assert.equal(result.verified, false);
});

test('the assistant performs no external fetch for matching or unmatched questions', async () => {
  const {createLegalAssistantService} = await load();
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => { calls += 1; throw new Error('external request is forbidden'); };
  try {
    const service = createLegalAssistantService();
    await service.askLegalAssistant('ما الحد الأقصى للسرعة على الطريق السريع؟');
    await service.askLegalAssistant('كم سعر سيارة مستعملة؟');
    assert.equal(calls, 0);
  } finally {
    if (originalFetch) globalThis.fetch = originalFetch;
    else delete globalThis.fetch;
  }
  const source = read('src/legal-assistant.mjs');
  assert.doesNotMatch(source, /fetch\s*\(|getGenerativeModel|generateContent|Pollinations|Firebase AI Logic/u);
});

test('blank, cancelled, and attachment requests are handled without cloud services', async () => {
  const {createLegalAssistantService} = await load();
  const service = createLegalAssistantService();
  assert.equal((await service.askLegalAssistant('   ')).kind, 'invalid');
  const controller = new AbortController();
  controller.abort();
  assert.equal((await service.askLegalAssistant('سؤال صالح', {signal: controller.signal})).kind, 'cancelled');
  const attachment = await service.askLegalAssistant('اشرح هذه الصورة', {attachments: [{name: 'road.png', type: 'image/png', size: 4}]});
  assert.equal(attachment.kind, 'unavailable');
  assert.match(attachment.answer, /الأسئلة النصية فقط/u);
});
