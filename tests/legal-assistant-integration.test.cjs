'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('legal assistant stays on Android study screens and offers explicit per-question local/cloud modes', () => {
  const app = read('src/app.js');
  const ui = read('src/legal-assistant-ui.mjs');
  const assistant = read('src/legal-assistant.mjs');
  const html = read('index.html');
  assert.match(app, /initializeLegalAssistantUI\(\{isAvailable:\(\)=>Capacitor\.isNativePlatform\(\)&&Capacitor\.getPlatform\(\)==='android'\}\)/u);
  assert.match(app, /legalAssistantUI\.setVisible\(view === 'lessons' \|\| view === 'lesson'\)/u);
  assert.doesNotMatch(app, /legalAssistantUI\.setVisible\(view === 'home'/u);
  assert.match(ui, /legalAssistantCloudConsent/u);
  assert.match(ui, /assistant\.askLegalAssistant\(question, options\)/u);
  assert.match(ui, /options\.signal = requestController\.signal/u);
  assert.match(ui, /result\?\.kind === 'ai'/u);
  assert.match(html, /id="legalAssistantLocalMode" type="radio"[^>]*checked/u);
  assert.match(html, /id="legalAssistantCloudConsent" type="radio"/u);
  assert.match(ui, /const mode = cloudConsent\?\.checked === true \? 'cloud' : 'local'/u);
  assert.match(ui, /resetModeToLocal\(\)/u);
  assert.match(ui, /mode === 'cloud'/u);
  assert.match(ui, /https:\/\/pollinations\.ai\/privacy/u);
  assert.match(ui, /https:\/\/pollinations\.ai\/terms/u);
  assert.match(assistant, /text\.pollinations\.ai/u);
  assert.match(ui, /fab\.hidden = !visible \|\| !available/u);
});

test('local mode stays offline; explicit cloud mode uses the public endpoint only after per-question consent', () => {
  const assistant = read('src/legal-assistant.mjs');
  const ui = read('src/legal-assistant-ui.mjs');
  assert.match(assistant, /findLocalLegalAnswer/u);
  assert.match(assistant, /kind: 'not-found'/u);
  assert.match(assistant, /localResult\?\.kind !== 'not-found'/u);
  assert.match(assistant, /mode === 'local'/u);
  assert.match(assistant, /mode === 'cloud'/u);
  assert.match(assistant, /allowCloud !== true/u);
  assert.match(assistant, /https:\/\/text\.pollinations\.ai\//u);
  assert.match(assistant, /credentials: 'omit'/u);
  assert.match(assistant, /referrerPolicy: 'no-referrer'/u);
  assert.match(ui, /CLOUD_DRAFT_NOTICE/u);
});

test('unused backend implementation and Android bridge files are absent; historical notes remain', () => {
  const removed = [
    'worker/index.mjs',
    'wrangler.jsonc',
    'src/legal-proxy-assistant.mjs',
    'src/legal-proxy-client.mjs',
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
  assert.match(read('worker/README.md'), /سجل تاريخي فقط/u);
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
