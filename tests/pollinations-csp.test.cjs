'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {makeSecurityHeaders, normalizeWorkerOrigin} = require('../scripts/security.cjs');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const testIndex = () => read('index.html').replace(/<script id="bootGuard">[\s\S]*?<\/script>/u, '<script id="bootGuard">/* test guard */</script>');

function connectSource(csp) {
  const directive = csp.split(';').map(part => part.trim()).find(part => part.startsWith('connect-src '));
  assert.ok(directive, 'CSP must contain a connect-src directive');
  return directive;
}

test('an unconfigured Worker stays absent while CSP allows only the Pollinations text origin', () => {
  const sourceIndex = testIndex();
  const csp = makeSecurityHeaders(sourceIndex)['content-security-policy'];
  const connect = connectSource(csp);
  assert.match(connect, /(?:^|\s)https:\/\/text\.pollinations\.ai(?:\s|$)/u);
  assert.doesNotMatch(connect, /workers\.dev/u);
  assert.doesNotMatch(connect, /(?:^|\s)https:(?:\s|$)/u);
  assert.equal(read('public/runtime-config.js').match(/legalAssistantWorkerEndpoint\s*:\s*(['"])(.*?)\1/u)?.[2], '');
});

test('CSP allows only the exact origin of an explicitly configured HTTPS workers.dev endpoint', () => {
  const sourceIndex = testIndex();
  const endpoint = 'https://patente-b-fallback.workers.dev';
  const csp = makeSecurityHeaders(sourceIndex, {workerEndpoint: endpoint})['content-security-policy'];
  const connect = connectSource(csp);
  assert.match(connect, /(?:^|\s)https:\/\/patente-b-fallback\.workers\.dev(?:\s|$)/u);
  assert.doesNotMatch(connect, /(?:^|\s)https:(?:\s|$)/u);
  assert.equal(normalizeWorkerOrigin(endpoint), 'https://patente-b-fallback.workers.dev');
  assert.equal(normalizeWorkerOrigin(`${endpoint}/prefix`), endpoint);
  for (const invalid of [
    'http://patente-b-fallback.workers.dev',
    'https://patente-b-fallback.workers.dev.evil.example',
    'https://user:pass@patente-b-fallback.workers.dev'
  ]) {
    assert.equal(normalizeWorkerOrigin(invalid), '', invalid);
  }
});
