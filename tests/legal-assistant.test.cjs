'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

test('Firebase AI Logic is configured with the supported free-tier Gemini model and the sourced system instruction', async () => {
  const {createLegalAssistantService, LEGAL_ASSISTANT_MODEL, GROQ_FALLBACK_ENABLED} = await import('../src/legal-assistant.mjs');
  const calls = {initialize: 0, generated: [], fetch: []};
  let modelOptions;
  const sdk = {
    getApps: () => [],
    initializeApp: (config, name) => { calls.initialize += 1; return {name, config}; },
    GoogleAIBackend: class {},
    getAI: (app, options) => ({app, options}),
    getGenerativeModel: (_ai, options) => { modelOptions = options; return {generateContent: async question => { calls.generated.push(question); return {response: {text: () => 'إجابة تعليمية من مصدر سياقي.'}}; }}; }
  };
  const service = createLegalAssistantService({
    sdk,
    config: {apiKey: 'public-test', projectId: 'project-test', appId: 'app-test'},
    fetchImpl: async (url, options) => { calls.fetch.push({url, options}); return {ok: true, text: async () => 'Art. 142 — limiti generali della velocità. https://www.normattiva.it/'}; }
  });

  assert.equal(LEGAL_ASSISTANT_MODEL, 'gemini-3.5-flash-lite');
  assert.equal(GROQ_FALLBACK_ENABLED, false);
  assert.equal(await service.initLegalAssistant(), true);
  assert.equal(calls.initialize, 1);
  assert.equal(calls.fetch[0].url, '/assets/codice_strada_summary.txt');
  assert.match(modelOptions.systemInstruction, /Art\. 142/u);
  assert.match(modelOptions.systemInstruction, /لا تخترع/u);
  assert.equal(modelOptions.model, LEGAL_ASSISTANT_MODEL);
  assert.equal(await service.askLegalAssistant('Qual è il limite generale?'), 'إجابة تعليمية من مصدر سياقي.');
  assert.deepEqual(calls.generated, ['Qual è il limite generale?']);
});

test('questions are capped at 200 characters and invalid input never reaches the model', async () => {
  const {createLegalAssistantService, MAX_QUESTION_LENGTH} = await import('../src/legal-assistant.mjs');
  let modelCalls = 0;
  const sdk = {
    getApps: () => [], initializeApp: (_config, name) => ({name}), GoogleAIBackend: class {},
    getAI: () => ({}), getGenerativeModel: () => ({generateContent: async () => { modelCalls += 1; return {response: {text: () => 'ok'}}; }})
  };
  const service = createLegalAssistantService({sdk, config: {apiKey:'x',projectId:'p',appId:'a'}, fetchImpl: async () => ({ok:true,text:async()=> 'context'})});
  assert.equal(MAX_QUESTION_LENGTH, 200);
  assert.match(await service.askLegalAssistant('x'.repeat(201)), /200/u);
  assert.match(await service.askLegalAssistant('   '), /اكتب|Scrivi/u);
  assert.equal(modelCalls, 0);
  assert.equal(await service.askLegalAssistant('x'.repeat(200)), 'ok');
  assert.equal(modelCalls, 1);
});

test('initialization fails closed when the official traffic-rule context is unavailable', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  let modelCreated = false;
  const sdk = {
    getApps: () => [], initializeApp: (_config, name) => ({name}), GoogleAIBackend: class {},
    getAI: () => ({}), getGenerativeModel: () => { modelCreated = true; return {}; }
  };
  const service = createLegalAssistantService({sdk, config: {apiKey:'x',projectId:'p',appId:'a'}, fetchImpl: async () => ({ok:false,status:404})});
  assert.equal(await service.initLegalAssistant(), false);
  assert.equal(modelCreated, false);
  assert.match(await service.askLegalAssistant('Domanda'), /Firebase AI Logic/u);
});

test('the chat UI is dark, home-only, bilingual, bounded, and does not store the chat history', () => {
  const fs = require('node:fs');
  const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');
  const css = fs.readFileSync(require.resolve('../src/legal-assistant.css'), 'utf8');
  const ui = fs.readFileSync(require.resolve('../src/legal-assistant-ui.mjs'), 'utf8');
  assert.match(html, /id="legalAssistantFab"[^>]*hidden/u);
  assert.match(html, /id="legalAssistantDialog"[^>]*aria-labelledby="legalAssistantTitle"/u);
  assert.match(html, /id="legalAssistantTitle"[^>]*>[\s\S]*?المساعد القانوني/u);
  assert.match(html, /id="legalAssistantHistory"[^>]*role="log"/u);
  assert.match(html, /id="legalAssistantInput"[^>]*maxlength="200"/u);
  assert.match(ui, /setTimeoutImpl\(resolve, 2000\)/u);
  assert.match(ui, /content\.textContent = text/u);
  assert.match(ui, /setHomeVisible\(visible\)/u);
  assert.match(css, /background:\s*#1e293b/u);
  assert.match(css, /#10b981/u);
  assert.doesNotMatch(ui, /localStorage|sessionStorage/u);
});
