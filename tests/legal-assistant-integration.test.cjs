'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('legal assistant UI is initialized once and only shown on the home view', () => {
  const app = read('src/app.js');
  assert.match(app, /initializeLegalAssistantUI/u);
  assert.match(app, /legalAssistantUI\.setHomeVisible\(view === 'home' \|\| view === 'lessons'\)/u);
});

test('Firebase AI Logic endpoint is allowed while Groq is not configured as a client fallback', () => {
  const security = read('scripts/security.cjs');
  const assistant = read('src/legal-assistant.mjs');
  assert.match(assistant, /LEGAL_ASSISTANT_MODEL = 'gemini-3\.8-flash'/u);
  assert.match(assistant, /LEGAL_ASSISTANT_FALLBACK_MODEL = 'gemini-3\.5-flash-lite'/u);
  assert.match(assistant, /Number\(status\) === 429/u);
  assert.match(security, /https:\/\/firebasevertexai\.googleapis\.com/u);
  assert.match(assistant, /GROQ_FALLBACK_ENABLED = false/u);
  assert.doesNotMatch(assistant, /GROQ_API_KEY|api\.groq\.com|Authorization.*Bearer/u);
});

test('traffic summary is included in the offline shell and copied with the PWA assets', () => {
  const sw = read('public/sw.js');
  const builder = read('scripts/build-pwa.cjs');
  const summary = read('public/assets/codice_strada_summary.txt');
  assert.match(sw, /\/assets\/codice_strada_summary\.txt/u);
  assert.match(builder, /fs\.cpSync\(publicDir, dist, \{recursive: true\}\)/u);
  assert.equal((summary.match(/^\d+\)/gmu) || []).length, 10);
  assert.match(summary, /المادة 117/u);
  assert.match(summary, /Art\. 142/u);
  assert.match(summary, /لا تخترع|لا تعمم/u);
});
