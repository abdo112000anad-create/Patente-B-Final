'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('Android lesson assistant is wired only to the bundled local service', () => {
  const app = read('src/app.js');
  const ui = read('src/legal-assistant-ui.mjs');
  const assistant = read('src/legal-assistant.mjs');
  assert.match(app, /import \{initializeLegalAssistantUI\} from '\.\/legal-assistant-ui\.mjs'/u);
  assert.match(app, /import \{createLegalAssistantService\} from '\.\/legal-assistant\.mjs'/u);
  assert.match(app, /assistant:\{initLegalAssistant:legalAssistantService\.initLegalAssistant,askLegalAssistant:legalAssistantService\.askLegalAssistant\}/u);
  assert.match(app, /legalAssistantUI\.setVisible\(view === 'lessons' \|\| view === 'lesson'\)/u);
  assert.match(assistant, /findLocalLegalAnswer\(question\)/u);
  assert.match(ui, /جارٍ البحث في قاعدة المعرفة المحلية/u);
  assert.doesNotMatch(`${app}\n${assistant}\n${ui}`, /Pollinations|Firebase AI Logic|firebasevertexai|getGenerativeModel|generateContent|https?:\/\/[^'"\s]+\/v1\/legal-assistant|Authorization:\s*Bearer/u);
});

test('assistant disclosure and controls describe an offline, text-only experience', () => {
  const html = read('index.html');
  assert.match(html, /36 schede legali incluse nell'app/u);
  assert.match(html, /36 سجلًا قانونيًا مضمنًا بالتطبيق/u);
  assert.match(html, /لا يُستدعى أي مساعد ذكي بعيد/u);
  assert.match(html, /id="legalAssistantInput"/u);
  assert.match(html, /id="legalAssistantSend"/u);
  for (const removedControl of ['legalAssistantAttach', 'legalAssistantFileInput', 'legalAssistantRecord', 'legalAssistantDictate', 'legalAssistantQuota']) {
    assert.doesNotMatch(html, new RegExp(`id="${removedControl}"`, 'u'));
  }
  const dialog = html.match(/<dialog id="legalAssistantDialog"[\s\S]*?<\/dialog>/u)?.[0] || '';
  assert.doesNotMatch(dialog, /Pollinations|Firebase AI Logic|Gemini|type="file"/iu);
});

test('microphone permission and native assistant network plugin are absent', () => {
  const main = read('android/app/src/main/java/it/patenteb/sideload/v29/MainActivity.java');
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.doesNotMatch(main, /LegalAssistantIOPlugin|registerPlugin\(LegalAssistantIOPlugin/u);
  assert.doesNotMatch(manifest, /android\.permission\.RECORD_AUDIO|android\.speech\.action\.RECOGNIZE_SPEECH/u);
  assert.equal(fs.existsSync(path.join(root, 'android/app/src/main/java/it/patenteb/sideload/v29/LegalAssistantIOPlugin.java')), false);
});

test('experimental assistant Worker implementation is not shipped or referenced', () => {
  const app = read('src/app.js');
  const runtimeConfig = read('public/runtime-config.js');
  assert.equal(fs.existsSync(path.join(root, 'worker/src/index.mjs')), false);
  assert.doesNotMatch(`${app}\n${runtimeConfig}`, /legalAssistantWorkerEndpoint|legal-assistant-worker|GROQ_API_KEY|workers\.dev/u);
});
