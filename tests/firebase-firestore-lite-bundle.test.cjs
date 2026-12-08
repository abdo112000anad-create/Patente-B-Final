'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const esbuild = require('esbuild');

const root = path.resolve(__dirname, '..');

test('application bundle uses Firestore Lite and excludes full-SDK persistence transactions', async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'patente-b-firestore-lite-'));
  const outfile = path.join(temp, 'app.bundle.js');
  try {
    await esbuild.build({
      entryPoints: [path.join(root, 'src/app.js')], outfile,
      bundle: true, format: 'iife', platform: 'browser', target: ['chrome80'],
      charset: 'utf8', legalComments: 'none', sourcemap: false
    });
    const bundle = fs.readFileSync(outfile, 'utf8');
    const transactionRefs = bundle.match(/runTransaction/g) || [];
    assert.equal(transactionRefs.length, 0, `Found ${transactionRefs.length} runTransaction references in the temporary application bundle`);
    assert.match(fs.readFileSync(path.join(root, 'src/firebase-account.mjs'), 'utf8'), /from 'firebase\/firestore\/lite'/);
  } finally {
    fs.rmSync(temp, {recursive: true, force: true});
  }
});
