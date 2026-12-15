'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
test('account module has no assistant-specific token API', () => {
  const source = fs.readFileSync(path.join(__dirname, '../src/firebase-account.mjs'), 'utf8');
  assert.doesNotMatch(source, /getIdTokenFor/);
});
