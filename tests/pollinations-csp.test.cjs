'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {makeSecurityHeaders} = require('../scripts/security.cjs');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const pollinationsOrigin = 'https://text.pollinations.ai';

function connectSource(csp) {
  const directive = csp.split(';').map(part => part.trim()).find(part => part.startsWith('connect-src '));
  assert.ok(directive, 'CSP must contain a connect-src directive');
  return directive;
}

function assertNarrowPollinationsAllowance(csp, label) {
  const connect = connectSource(csp);
  assert.match(connect, /(?:^|\s)https:\/\/text\.pollinations\.ai(?:\s|$)/u, `${label} should allow the exact Pollinations HTTPS origin`);
  assert.doesNotMatch(connect, /(?:^|\s)https:(?:\s|$)/u, `${label} must not allow arbitrary HTTPS origins`);
}

test('consent-gated Pollinations endpoint is present in the server CSP and generated PWA headers', () => {
  const builtIndex = read('dist/index.html');
  const generatedHeaders = read('public/_headers');
  const responseCsp = makeSecurityHeaders(builtIndex)['content-security-policy'];
  const metaCsp = builtIndex.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/u)?.[1];
  const staticCsp = generatedHeaders.match(/^\s*content-security-policy:\s*(.+)$/mu)?.[1];

  assert.ok(metaCsp, 'PWA build should emit a CSP meta policy');
  assert.ok(staticCsp, 'static hosting headers should emit a CSP policy');
  assertNarrowPollinationsAllowance(responseCsp, 'server response CSP');
  assertNarrowPollinationsAllowance(metaCsp, 'PWA meta CSP');
  assertNarrowPollinationsAllowance(staticCsp, 'static hosting CSP');
});
