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

test('assistant CSP allows Pollinations only on its fixed HTTPS origin and excludes Worker endpoints', () => {
  const headers = makeSecurityHeaders(testIndex());
  const connect = connectSource(headers['content-security-policy']);
  assert.match(connect, /(?:^|\s)https:\/\/text\.pollinations\.ai(?:\s|$)/u);
  assert.doesNotMatch(connect, /workers\.dev|https:\s/u);
  assert.equal(headers['x-app-version'], '89');
  assert.doesNotMatch(read('public/runtime-config.js'), /legalAssistantWorkerEndpoint/u);
});

test('Content Security Policy keeps scripts, frames, and objects restricted', () => {
  const csp = makeSecurityHeaders(testIndex())['content-security-policy'];
  assert.match(csp, /default-src 'self'/u);
  assert.match(csp, /object-src 'none'/u);
  assert.match(csp, /frame-ancestors 'none'/u);
  assert.match(csp, /frame-src https:\/\/patente-b-arabic\.firebaseapp\.com/u);
});
