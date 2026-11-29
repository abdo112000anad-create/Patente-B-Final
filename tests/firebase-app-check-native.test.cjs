const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const source = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('local-only Android assistant does not initialize Firebase App Check or the legacy Proxy at startup', () => {
  const main = source('android/app/src/main/java/it/patenteb/sideload/v29/MainActivity.java');
  const app = source('src/app.js');
  assert.doesNotMatch(main, /FirebaseAppCheckPlugin|LegalAssistantProxyPlugin|initializeFirebaseAppCheck|PlayIntegrityAppCheckProviderFactory/u);
  assert.doesNotMatch(app, /configureLegalAssistantProxy|NativeFirebaseAppCheck|NativeLegalAssistantProxy|registerPlugin\('FirebaseAppCheck'\)|registerPlugin\('LegalAssistantProxy'\)/u);
});

test('Android dependency includes Play Integrity provider without embedding a secret', () => {
  const gradle = source('android/app/build.gradle');
  assert.match(gradle, /com\.google\.firebase:firebase-appcheck-playintegrity:19\.0\.1/);
  assert.doesNotMatch(gradle, /DebugAppCheckProviderFactory|service.account|private.key/i);
});

test('JS plugin exposes on-demand token retrieval and rejects all unavailable/empty-token cases', () => {
  const plugin = source('android/app/src/main/java/it/patenteb/sideload/v29/FirebaseAppCheckPlugin.java');
  assert.match(plugin, /@CapacitorPlugin\(name = "FirebaseAppCheck"\)/);
  assert.match(plugin, /@PluginMethod\s+public void getToken\(PluginCall call\)/);
  assert.match(plugin, /getAppCheckToken\(false\)/);
  assert.match(plugin, /!task\.isSuccessful\(\) \|\| task\.getResult\(\) == null/);
  assert.match(plugin, /value == null \|\| value\.trim\(\)\.isEmpty\(\)/);
  assert.match(plugin, /call\.reject\("app-check-unavailable"\)/);
  assert.match(plugin, /call\.reject\("app-check-token-failed"\)/);
  assert.match(plugin, /call\.reject\("app-check-token-empty"\)/);
  assert.doesNotMatch(plugin, /DebugAppCheckProviderFactory/);
});
