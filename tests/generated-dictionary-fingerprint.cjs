'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');

function generatedDictionarySha256(bytes) {
  const text = Buffer.isBuffer(bytes) ? bytes.toString('utf8') : String(bytes);
  const timestampPattern = /"generated_at_utc"\s*:\s*"[^"]*"/gu;
  const matches = text.match(timestampPattern) || [];
  assert.equal(matches.length, 1, 'generated dictionary must contain exactly one generated_at_utc timestamp');
  const normalized = text.replace(
    /("generated_at_utc"\s*:\s*")[^"]*(")/u,
    '$1<generated-at-utc>$2',
  );
  return crypto.createHash('sha256').update(normalized).digest('hex');
}

module.exports = {generatedDictionarySha256};
