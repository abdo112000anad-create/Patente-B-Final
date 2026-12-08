'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('no experimental assistant Worker implementation or endpoint ships in v92', () => {
  for (const file of ['worker/src/index.mjs', 'worker/index.mjs', 'src/legal-proxy-assistant.mjs', 'src/legal-proxy-client.mjs']) {
    assert.equal(fs.existsSync(path.join(root, file)), false, `${file} must not ship`);
  }
  const appFiles = ['src/app.js', 'src/legal-assistant.mjs', 'src/legal-assistant-ui.mjs', 'index.html', 'public/runtime-config.js'];
  const source = appFiles.map(read).join('\n');
  assert.doesNotMatch(source, /legalAssistantWorkerEndpoint|legal-assistant-worker|workers\.dev|GROQ_API_KEY|api\.groq\.com|Pollinations|Firebase AI Logic|generateContent/u);
  assert.match(read('src/legal-assistant.mjs'), /findLocalLegalAnswer\(question\)/u);
});
