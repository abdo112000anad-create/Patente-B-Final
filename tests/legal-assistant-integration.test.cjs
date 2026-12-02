'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('assistant is a single cloud path shown on lessons, with typing and Android dictation but no mode selector', () => {
  const app = read('src/app.js');
  const ui = read('src/legal-assistant-ui.mjs');
  const assistant = read('src/legal-assistant.mjs');
  const systemPrompt = read('src/legal-assistant-system-prompt.mjs');
  const context = read('src/legal-assistant-context.mjs');
  const html = read('index.html');
  assert.match(app, /legalAssistantUI\.setVisible\(view === 'lessons' \|\| view === 'lesson'\)/u);
  assert.match(app, /assistant:\{initLegalAssistant:legalAssistantService\.initLegalAssistant,askLegalAssistant:legalAssistantService\.askLegalAssistant,dictate:\(\)=>LegalAssistantIO\.dictate\(\),speakArabic:/u);
  assert.match(app, /firebaseAIModelProvider|firebaseAppCheck:FirebaseAppCheck/u);
  assert.match(assistant, /analyzeMultimodalFiles/u);
  assert.match(assistant, /createFirebaseAIModelProvider/u);
  assert.match(assistant, /POLLINATIONS_TEXT_ENDPOINT = 'https:\/\/text\.pollinations\.ai\/'/u);
  assert.match(assistant, /method: 'GET'/u);
  assert.match(app, /officialSourceProvider:/u);
  assert.match(app, /getLessonContext:\(\)=>buildLegalAssistantLessonContext\(lessonModules,currentLessonId,currentLessonIndex\)/u);
  assert.match(context, /exampleAr: lesson\.example_ar/u);
  assert.match(ui, /assistant\.askLegalAssistant\(prompt, options\)/u);
  assert.match(ui, /assistant\.dictate\(\)/u);
  assert.match(ui, /input\.value = recognized\.trim\(\)/u);
  assert.doesNotMatch(ui, /mode|allowCloud|consent/u);
  assert.match(html, /id="legalAssistantFab"/u);
  assert.match(html, /id="legalAssistantInput"/u);
  assert.match(html, /id="legalAssistantDictate"/u);
  assert.doesNotMatch(html, /legalAssistantLocalMode|legalAssistantCloudConsent|legal-assistant-mode-switch/u);
  assert.doesNotMatch(html, /id="legalAssistantHistory"[^>]*>[\s\S]*?المساعد: مرحبًا/u);
  assert.match(assistant, /Firebase AI Logic — gemini-3\.8-flash/u);
  assert.match(assistant, /credentials: 'omit'/u);
  assert.doesNotMatch(assistant, /workerEndpoint|legalAssistantWorkerEndpoint|GROQ_API_KEY/u);
  assert.doesNotMatch(`${assistant}\n${app}`, /Authorization:\s*Bearer|GROQ_API_KEY|GEMINI_API_KEY/u);
});

test('assistant shows only successfully retrieved official ACI article links and keeps limits outside chat', () => {
  const ui = read('src/legal-assistant-ui.mjs');
  const assistant = read('src/legal-assistant.mjs');
  const systemPrompt = read('src/legal-assistant-system-prompt.mjs');
  const html = read('index.html');
  assert.match(ui, /source\?\.retrieved !== true/u);
  assert.match(ui, /aci\.gov\.it/u);
  assert.match(ui, /link\.rel = 'noopener noreferrer'/u);
  assert.match(assistant, /function validRetrievedArticles/u);
  assert.match(assistant, /sourceRetrievalComplete:/u);
  assert.match(assistant, /sanitizeGeneratedAnswer/u);
  assert.match(systemPrompt, /لا تدّعِ إجراء بحث حي شامل على الويب/u);
  assert.match(html, /Pollinations\.ai Free API Classic/u);
  assert.match(html, /لا تدخل بيانات شخصية أو حساسة/u);
  assert.match(html, /لا ضمان للتوفر أو الدقة/u);
  assert.match(html, /احتمال تخزين عام/u);
  assert.match(html, /Normattiva/u);
  assert.ok(html.indexOf('legal-assistant-privacy') < html.indexOf('<dialog id="legalAssistantDialog"'));
});

test('Android speech permission and cancellation produce text only; ACI network retrieval uses a fixed official host', () => {
  const plugin = read('android/app/src/main/java/it/patenteb/sideload/v29/LegalAssistantIOPlugin.java');
  const main = read('android/app/src/main/java/it/patenteb/sideload/v29/MainActivity.java');
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.match(main, /registerPlugin\(LegalAssistantIOPlugin\.class\)/u);
  assert.match(plugin, /requestPermissionForAlias\("microphone"/u);
  assert.match(plugin, /Intent\(RecognizerIntent\.ACTION_RECOGNIZE_SPEECH\)/u);
  assert.match(plugin, /Activity\.RESULT_CANCELED/u);
  assert.match(plugin, /dictationResult\("permission-denied"/u);
  assert.match(plugin, /dictationResult\("recognized", text\)/u);
  assert.match(plugin, /put\("text", text\)/u);
  assert.doesNotMatch(plugin, /put\("audio|upload.*audio|https?:\/\/[^" ]+\?url=/iu);
  assert.match(manifest, /android\.permission\.RECORD_AUDIO/u);
  assert.match(manifest, /android\.speech\.action\.RECOGNIZE_SPEECH/u);
  assert.match(plugin, /MAX_ARTICLES = 3/u);
  assert.match(plugin, /new URL\("https:\/\/aci\.gov\.it" \+ path\)/u);
  assert.match(plugin, /https:\/\/aci\.gov\.it" \+ path/u);
  assert.match(plugin, /hasClassToken\(classMatcher\.group\(1\), "comma"\)/u);
  assert.match(plugin, /idMatcher\.group\(1\)\.startsWith\("comma-"\)/u);
  assert.match(plugin, /article:modified_time/u);
});

test('unused legacy proxy implementations are absent and historical backend notes are retained', () => {
  const removed = [
    'worker/index.mjs', 'wrangler.jsonc', 'src/legal-proxy-assistant.mjs', 'src/legal-proxy-client.mjs',
    'android/app/src/main/java/it/patenteb/sideload/v29/FirebaseAppCheckPlugin.java',
    'android/app/src/main/java/it/patenteb/sideload/v29/LegalAssistantProxyPlugin.java',
    'android/app/src/main/java/it/patenteb/sideload/v29/LegalAssistantPinPolicy.java',
    'native/android/src/main/java/it/patenteb/sideload/v29/LegalAssistantProxyPlugin.java',
    'native/android/src/main/java/it/patenteb/sideload/v29/LegalAssistantPinPolicy.java',
    'android/app/src/test/java/it/patenteb/sideload/v29/LegalAssistantPinPolicyTest.java'
  ];
  for (const file of removed) assert.equal(fs.existsSync(path.join(root, file)), false, `${file} should not ship`);
  const main = read('android/app/src/main/java/it/patenteb/sideload/v29/MainActivity.java');
  const gradle = read('android/app/build.gradle');
  const runtimeConfig = read('public/runtime-config.js');
  assert.doesNotMatch(main, /FirebaseAppCheck|LegalAssistantProxy|PlayIntegrityAppCheck/u);
  assert.doesNotMatch(gradle, /firebase-appcheck-playintegrity|okhttp3/u);
  assert.doesNotMatch(runtimeConfig, /legalAssistantProxyEndpoint/u);
  assert.match(read('worker/README.md'), /مصدر محلي غير منشور/u);
  assert.match(read('worker/TLS-PINNING.md'), /أرشيف فقط/u);
});

test('traffic summary remains packaged for offline fixtures', () => {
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
