'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {makeSecurityHeaders} = require('../scripts/security.cjs');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const testIndex = () => read('index.html').replace(/<script id="bootGuard">[\s\S]*?<\/script>/u, '<script id="bootGuard">/* test guard */</script>');

function connectSource(csp) {
  const directive = csp.split(';').map(part => part.trim()).find(part => part.startsWith('connect-src '));
  assert.ok(directive, 'CSP must contain a connect-src directive');
  return directive;
}

test('CSP excludes all assistant AI providers and experimental Worker endpoints', () => {
  const headers = makeSecurityHeaders(testIndex());
  const csp = headers['content-security-policy'];
  const connect = connectSource(csp);
  assert.doesNotMatch(connect, /firebasevertexai|pollinations|workers\.dev|groq\.com/u);
  assert.doesNotMatch(read('public/runtime-config.js'), /legalAssistantWorkerEndpoint|POLLINATIONS|GEMINI_API_KEY/u);
  assert.equal(headers['x-app-version'], '92');
  assert.match(headers['permissions-policy'], /microphone=\(\)/u);
});

test('Content Security Policy keeps authentication endpoints and browser resources restricted', () => {
  const csp = makeSecurityHeaders(testIndex())['content-security-policy'];
  assert.match(csp, /connect-src 'self' https:\/\/identitytoolkit\.googleapis\.com/u);
  assert.match(csp, /default-src 'self'/u);
  assert.match(csp, /object-src 'none'/u);
  assert.match(csp, /frame-ancestors 'none'/u);
  assert.match(csp, /frame-src https:\/\/patente-b-arabic\.firebaseapp\.com/u);
  assert.doesNotMatch(csp, /firebasevertexai\.googleapis\.com/u);
});
