'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

test('Firebase AI Logic uses the documented models and the SDK Content system-instruction shape', async () => {
  const {
    createLegalAssistantService,
    LEGAL_ASSISTANT_MODEL,
    LEGAL_ASSISTANT_FALLBACK_MODEL,
    GROQ_FALLBACK_ENABLED
  } = await import('../src/legal-assistant.mjs');
  const calls = {initialize: 0, generated: [], fetch: []};
  const modelOptions = [];
  const sdk = {
    getApps: () => [],
    initializeApp: (config, name) => { calls.initialize += 1; return {name, config}; },
    GoogleAIBackend: class {},
    getAI: (app, options) => ({app, options}),
    getGenerativeModel: (_ai, options) => {
      modelOptions.push(options);
      return {
        generateContent: async question => {
          calls.generated.push({model: options.model, question});
          return {response: {text: () => 'إجابة تعليمية من مصدر سياقي.'}};
        }
      };
    }
  };
  const service = createLegalAssistantService({
    sdk,
    config: {apiKey: 'public-test', projectId: 'project-test', appId: 'app-test'},
    fetchImpl: async (url, options) => {
      calls.fetch.push({url, options});
      return {ok: true, text: async () => 'Art. 142 — limiti generali della velocità. https://www.normattiva.it/'};
    }
  });

  assert.equal(LEGAL_ASSISTANT_MODEL, 'gemini-3.8-flash');
  assert.equal(LEGAL_ASSISTANT_FALLBACK_MODEL, 'gemini-3.5-flash-lite');
  assert.equal(GROQ_FALLBACK_ENABLED, false);
  assert.equal(await service.initLegalAssistant(), true);
  assert.equal(calls.initialize, 1);
  assert.equal(calls.fetch[0].url, '/assets/codice_strada_summary.txt');
  assert.equal(modelOptions.length, 2);
  assert.deepEqual(modelOptions.map(options => options.model), [LEGAL_ASSISTANT_MODEL, LEGAL_ASSISTANT_FALLBACK_MODEL]);
  for (const options of modelOptions) {
    assert.equal(options.systemInstruction.role, 'system');
    assert.match(options.systemInstruction.parts[0].text, /Art\. 142/u);
    assert.match(options.systemInstruction.parts[0].text, /لا تخترع/u);
  }
  assert.equal(await service.askLegalAssistant('Qual è il limite generale?'), 'إجابة تعليمية من مصدر سياقي.');
  assert.deepEqual(calls.generated, [{model: LEGAL_ASSISTANT_MODEL, question: 'Qual è il limite generale?'}]);
});

test('one HTTP 429 triggers exactly one Gemini Flash Lite fallback attempt', async () => {
  const {createLegalAssistantService, LEGAL_ASSISTANT_MODEL, LEGAL_ASSISTANT_FALLBACK_MODEL} = await import('../src/legal-assistant.mjs');
  const attempts = [];
  const sdk = {
    getApps: () => [],
    initializeApp: (_config, name) => ({name}),
    GoogleAIBackend: class {},
    getAI: () => ({}),
    getGenerativeModel: (_ai, options) => ({
      generateContent: async question => {
        attempts.push({model: options.model, question});
        if (options.model === LEGAL_ASSISTANT_MODEL) {
          const error = new Error('rate limit reached');
          error.code = 'request-error';
          error.customErrorData = {status: 429};
          throw error;
        }
        return {response: {text: () => 'إجابة بديلة.'}};
      }
    })
  };
  const service = createLegalAssistantService({
    sdk,
    config: {apiKey: 'x', projectId: 'p', appId: 'a'},
    fetchImpl: async () => ({ok: true, text: async () => 'context'})
  });

  assert.equal(await service.askLegalAssistant('Domanda breve'), 'إجابة بديلة.');
  assert.deepEqual(attempts, [
    {model: LEGAL_ASSISTANT_MODEL, question: 'Domanda breve'},
    {model: LEGAL_ASSISTANT_FALLBACK_MODEL, question: 'Domanda breve'}
  ]);
  assert.equal(service.getLastFailure(), null);
});

test('a failed 429 fallback stops after one attempt and returns a connection error', async () => {
  const {createLegalAssistantService, LEGAL_ASSISTANT_MODEL, LEGAL_ASSISTANT_FALLBACK_MODEL} = await import('../src/legal-assistant.mjs');
  const attempts = [];
  const sdk = {
    getApps: () => [],
    initializeApp: (_config, name) => ({name}),
    GoogleAIBackend: class {},
    getAI: () => ({}),
    getGenerativeModel: (_ai, options) => ({
      generateContent: async () => {
        attempts.push(options.model);
        const error = new Error('quota exhausted');
        error.code = 'fetch-error';
        error.customErrorData = {status: 429};
        throw error;
      }
    })
  };
  const service = createLegalAssistantService({
    sdk,
    config: {apiKey: 'x', projectId: 'p', appId: 'a'},
    fetchImpl: async () => ({ok: true, text: async () => 'context'})
  });

  assert.match(await service.askLegalAssistant('Domanda'), /تعذر الاتصال/u);
  assert.deepEqual(attempts, [LEGAL_ASSISTANT_MODEL, LEGAL_ASSISTANT_FALLBACK_MODEL]);
  assert.equal(service.getLastFailure().customErrorData.status, 429);
});

test('non-429 errors such as a disabled Firebase API do not call the fallback model', async () => {
  const {createLegalAssistantService, LEGAL_ASSISTANT_MODEL} = await import('../src/legal-assistant.mjs');
  const attempts = [];
  const sdk = {
    getApps: () => [],
    initializeApp: (_config, name) => ({name}),
    GoogleAIBackend: class {},
    getAI: () => ({}),
    getGenerativeModel: (_ai, options) => ({
      generateContent: async question => {
        attempts.push({model: options.model, question});
        const error = new Error('The Firebase AI Logic API is not enabled.');
        error.code = 'api-not-enabled';
        error.customErrorData = {status: 403};
        throw error;
      }
    })
  };
  const service = createLegalAssistantService({
    sdk,
    config: {apiKey: 'x', projectId: 'p', appId: 'a'},
    fetchImpl: async () => ({ok: true, text: async () => 'context'})
  });

  assert.match(await service.askLegalAssistant('Domanda'), /تعذر الاتصال/u);
  assert.deepEqual(attempts, [{model: LEGAL_ASSISTANT_MODEL, question: 'Domanda'}]);
  assert.equal(service.getLastFailure().code, 'api-not-enabled');
});

test('questions are capped at 200 characters and invalid input never reaches the model', async () => {
  const {createLegalAssistantService, MAX_QUESTION_LENGTH, LEGAL_ASSISTANT_MODEL} = await import('../src/legal-assistant.mjs');
  const modelCalls = [];
  const sdk = {
    getApps: () => [], initializeApp: (_config, name) => ({name}), GoogleAIBackend: class {},
    getAI: () => ({}), getGenerativeModel: (_ai, options) => ({generateContent: async question => {
      modelCalls.push({model: options.model, question});
      return {response: {text: () => 'ok'}};
    }})
  };
  const service = createLegalAssistantService({sdk, config: {apiKey:'x',projectId:'p',appId:'a'}, fetchImpl: async () => ({ok:true,text:async()=> 'context'})});
  assert.equal(MAX_QUESTION_LENGTH, 200);
  assert.match(await service.askLegalAssistant('x'.repeat(201)), /200/u);
  assert.match(await service.askLegalAssistant('   '), /اكتب|Scrivi/u);
  assert.equal(modelCalls.length, 0);
  assert.equal(await service.askLegalAssistant('x'.repeat(200)), 'ok');
  assert.deepEqual(modelCalls, [{model: LEGAL_ASSISTANT_MODEL, question: 'x'.repeat(200)}]);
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
