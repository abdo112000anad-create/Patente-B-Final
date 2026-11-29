'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('legal assistant stays on Android study screens and shows an explicit cloud-consent control', () => {
  const app = read('src/app.js');
  const ui = read('src/legal-assistant-ui.mjs');
  const html = read('index.html');
  assert.match(app, /initializeLegalAssistantUI\(\{isAvailable:\(\)=>Capacitor\.isNativePlatform\(\)&&Capacitor\.getPlatform\(\)==='android'\}\)/u);
  assert.match(app, /legalAssistantUI\.setHomeVisible\(view === 'lessons'\)/u);
  assert.doesNotMatch(app, /setHomeVisible\(view === 'home'/u);
  assert.doesNotMatch(app, /configureLegalAssistantProxy|NativeFirebaseAppCheck|NativeLegalAssistantProxy/u);
  assert.match(ui, /legalAssistantCloudConsent/u);
  assert.match(ui, /assistant\.askLegalAssistant\(question, \{allowCloud\}\)/u);
  assert.match(ui, /result\?\.kind === 'ai'/u);
  assert.match(html, /id="legalAssistantCloudConsent" type="checkbox"/u);
  assert.match(html, /pollinations\.ai\/privacy/u);
  assert.match(ui, /fab\.hidden = !visible \|\| !available/u);
});

test('active assistant returns source-backed local answers first and sends unmatched questions only to Pollinations after consent', () => {
  const app = read('src/app.js');
  const bundle = read('public/app.bundle.js');
  const assistant = read('src/legal-assistant.mjs');
  const ui = read('src/legal-assistant-ui.mjs');
  assert.match(assistant, /findLocalLegalAnswer/u);
  assert.match(assistant, /kind: 'not-found'/u);
  assert.match(assistant, /localResult\?\.kind !== 'not-found'/u);
  assert.match(assistant, /allowCloud !== true/u);
  assert.match(assistant, /https:\/\/text\.pollinations\.ai\//u);
  assert.match(assistant, /credentials: 'omit'/u);
  assert.match(assistant, /referrerPolicy: 'no-referrer'/u);
  assert.match(ui, /CLOUD_DRAFT_NOTICE/u);
  assert.doesNotMatch(`${app}\n${bundle}\n${assistant}`, /configureLegalAssistantProxy|NativeFirebaseAppCheck|NativeLegalAssistantProxy|createLegalProxyClient|PINNED_PROXY_HOST|GROQ_API_KEY|GEMINI_API_KEY|api\.groq\.com|generativelanguage\.googleapis\.com/iu);
  assert.doesNotMatch(assistant, /GoogleAIBackend|getGenerativeModel|firebasevertexai\.googleapis\.com|legal-proxy/u);
});

test('legacy Worker still checks signed Firebase Auth and App Check before quota; the assistant no longer calls it', () => {
  const worker = read('worker/index.mjs');
  const config = read('wrangler.jsonc');
  const app = read('src/app.js');
  assert.match(worker, /verifyFirebaseIdToken\(match\[1\], env\)/u);
  assert.match(worker, /verifyAppCheck\(token, env\)/u);
  assert.ok(worker.indexOf('if (!userClaims)') < worker.indexOf('takeQuota(env, userClaims.sub)'));
  assert.ok(worker.indexOf('if (!appClaims)') < worker.indexOf('takeQuota(env, userClaims.sub)'));
  assert.doesNotMatch(worker, /allowedOrigins\(env\)\.length === 0/u);
  assert.match(config, /"workers_dev": true/u);
  assert.match(config, /"FIREBASE_PROJECT_ID": "patente-b-arabic"/u);
  assert.doesNotMatch(config, /GEMINI_API_KEY|AIza/u);
  assert.doesNotMatch(app, /configureLegalAssistantProxy|NativeLegalAssistantProxy/u);
});

test('legacy Android proxy source copies remain matched and are not referenced by the PWA', () => {
  const app = read('src/app.js');
  const main = read('android/app/src/main/java/it/patenteb/sideload/v29/MainActivity.java');
  const nativeMain = read('native/android/src/main/java/it/patenteb/sideload/v29/MainActivity.java');
  const gradle = read('android/app/build.gradle');
  const appPlugin = read('android/app/src/main/java/it/patenteb/sideload/v29/LegalAssistantProxyPlugin.java');
  const nativePlugin = read('native/android/src/main/java/it/patenteb/sideload/v29/LegalAssistantProxyPlugin.java');
  const appPins = read('android/app/src/main/java/it/patenteb/sideload/v29/LegalAssistantPinPolicy.java');
  const nativePins = read('native/android/src/main/java/it/patenteb/sideload/v29/LegalAssistantPinPolicy.java');
  assert.equal(main, nativeMain);
  assert.doesNotMatch(app, /configureLegalAssistantProxy|NativeLegalAssistantProxy/u);
  assert.match(main, /registerPlugin\(FirebaseAppCheckPlugin\.class\)/u);
  assert.match(main, /registerPlugin\(LegalAssistantProxyPlugin\.class\)/u);
  assert.match(main, /installAppCheckProviderFactory\(PlayIntegrityAppCheckProviderFactory\.getInstance\(\)\)/u);
  assert.match(gradle, /com\.squareup\.okhttp3:okhttp:4\.12\.0/u);
  assert.match(appPlugin, /certificatePinner\(LegalAssistantPinPolicy\.createCertificatePinner\(\)\)/u);
  assert.match(appPlugin, /header\("Authorization", "Bearer " \+ firebaseIdToken\)/u);
  assert.match(appPlugin, /header\("X-Firebase-AppCheck", appCheckToken\)/u);
  assert.match(appPlugin, /followRedirects\(false\)/u);
  assert.match(appPlugin, /LegalAssistantPinPolicy\.isAllowedEndpoint\(endpoint\)/u);
  assert.equal(nativePlugin, appPlugin);
  assert.equal(nativePins, appPins);
});

test('traffic summary remains packaged for offline fixtures and the retired Worker only', () => {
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
