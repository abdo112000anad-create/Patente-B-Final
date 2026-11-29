'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('legal assistant UI initializes once, stays on study screens, and is Android-only', () => {
  const app = read('src/app.js');
  const ui = read('src/legal-assistant-ui.mjs');
  assert.match(app, /initializeLegalAssistantUI\(\{isAvailable:\(\)=>Capacitor\.isNativePlatform\(\)&&Capacitor\.getPlatform\(\)==='android'\}\)/u);
  assert.match(app, /legalAssistantUI\.setHomeVisible\(view === 'lessons'\)/u);
  assert.doesNotMatch(app, /setHomeVisible\(view === 'home'/u);
  assert.doesNotMatch(app, /configureLegalAssistantProxy|NativeFirebaseAppCheck|NativeLegalAssistantProxy|getIdTokenForLegalAssistant|registerPlugin\('FirebaseAppCheck'\)|registerPlugin\('LegalAssistantProxy'\)/u);
  assert.match(ui, /fab\.hidden = !visible \|\| !available/u);
});

test('active assistant is local and deterministic while the prior Proxy implementation stays separate', () => {
  const app = read('src/app.js');
  const bundle = read('public/app.bundle.js');
  const assistant = read('src/legal-assistant.mjs');
  const proxy = read('src/legal-proxy-assistant.mjs');
  const client = read('src/legal-proxy-client.mjs');
  const security = read('scripts/security.cjs');
  assert.match(assistant, /findLocalLegalAnswer/u);
  assert.match(assistant, /kind: 'not-found'/u);
  assert.doesNotMatch(assistant, /createLegalProxyClient|proxyPlugin|fetch\(/u);
  assert.doesNotMatch(`${app}\n${bundle}`, /configureLegalAssistantProxy|NativeFirebaseAppCheck|NativeLegalAssistantProxy|createLegalProxyClient|PINNED_PROXY_HOST/u);
  assert.match(proxy, /LEGAL_ASSISTANT_MODEL = 'gemini-3\.8-flash'/u);
  assert.match(proxy, /LEGAL_ASSISTANT_FALLBACK_MODEL = 'gemini-3\.5-flash-lite'/u);
  assert.match(proxy, /GROQ_FALLBACK_ENABLED = false/u);
  assert.match(client, /PINNED_PROXY_HOST/u);
  assert.doesNotMatch(`${assistant}\n${client}\n${security}`, /GoogleAIBackend|getGenerativeModel|firebasevertexai\.googleapis\.com|GROQ_API_KEY|api\.groq\.com/u);
});

test('Worker checks signed Firebase Auth and App Check before quota or Gemini, without requiring a browser Origin', () => {
  const worker = read('worker/index.mjs');
  const config = read('wrangler.jsonc');
  assert.match(worker, /verifyFirebaseIdToken\(match\[1\], env\)/u);
  assert.match(worker, /verifyAppCheck\(token, env\)/u);
  assert.ok(worker.indexOf('if (!userClaims)') < worker.indexOf('takeQuota(env, userClaims.sub)'));
  assert.ok(worker.indexOf('if (!appClaims)') < worker.indexOf('takeQuota(env, userClaims.sub)'));
  assert.doesNotMatch(worker, /allowedOrigins\(env\)\.length === 0/u);
  assert.match(config, /"workers_dev": true/u);
  assert.match(config, /"FIREBASE_PROJECT_ID": "patente-b-arabic"/u);
  assert.doesNotMatch(config, /GEMINI_API_KEY|AIza/u);
});

test('legacy Proxy code stays separate and is not registered by the active Android app', () => {
  const app = read('src/app.js');
  const main = read('android/app/src/main/java/it/patenteb/sideload/v29/MainActivity.java');
  const nativeMain = read('native/android/src/main/java/it/patenteb/sideload/v29/MainActivity.java');
  const gradle = read('android/app/build.gradle');
  const appPlugin = read('android/app/src/main/java/it/patenteb/sideload/v29/LegalAssistantProxyPlugin.java');
  const nativePlugin = read('native/android/src/main/java/it/patenteb/sideload/v29/LegalAssistantProxyPlugin.java');
  const appPins = read('android/app/src/main/java/it/patenteb/sideload/v29/LegalAssistantPinPolicy.java');
  const nativePins = read('native/android/src/main/java/it/patenteb/sideload/v29/LegalAssistantPinPolicy.java');
  assert.equal(main, nativeMain);
  assert.doesNotMatch(`${app}\n${main}`, /configureLegalAssistantProxy|LegalAssistantProxyPlugin|FirebaseAppCheckPlugin|initializeFirebaseAppCheck/u);
  assert.match(gradle, /com\.squareup\.okhttp3:okhttp:4\.12\.0/u);
  assert.match(appPlugin, /certificatePinner\(LegalAssistantPinPolicy\.createCertificatePinner\(\)\)/u);
  assert.match(appPlugin, /header\("Authorization", "Bearer " \+ firebaseIdToken\)/u);
  assert.match(appPlugin, /header\("X-Firebase-AppCheck", appCheckToken\)/u);
  assert.match(appPlugin, /followRedirects\(false\)/u);
  assert.match(appPlugin, /LegalAssistantPinPolicy\.isAllowedEndpoint\(endpoint\)/u);
  assert.equal(nativePlugin, appPlugin);
  assert.equal(nativePins, appPins);
});

test('traffic summary remains packaged for the server-side prompt and checked offline fixtures', () => {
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
