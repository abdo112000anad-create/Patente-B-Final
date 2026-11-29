'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {auditProjectData} = require('../scripts/strict-content-audit.cjs');

const root = path.join(__dirname, '..');
function loadData() {
  return {
    database: JSON.parse(fs.readFileSync(path.join(root, 'public/assets/local_legal_database.json'), 'utf8')),
    course: JSON.parse(fs.readFileSync(path.join(root, 'data/lessons.json'), 'utf8')),
    support: JSON.parse(fs.readFileSync(path.join(root, 'data/lesson-support.json'), 'utf8'))
  };
}
function cloneData() {
  return structuredClone(loadData());
}

test('strict content audit passes the actual legal database, all 50 lessons, and their support records', () => {
  const result = auditProjectData(loadData());
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.summary, {
    databaseRecords: 2,
    modules: 11,
    lessons: 50,
    supportRecords: 50
  });
});

test('strict content audit rejects a missing or mismatched legal citation/source', () => {
  const data = cloneData();
  data.database[0].answer_ar = data.database[0].answer_ar.replace(/المادة\s*142/u, 'القانون');
  const missingCitation = auditProjectData(data);
  assert.ok(missingCitation.errors.some(error => error.includes('database record 1.answer_ar: missing المادة citation')));

  const mismatch = cloneData();
  mismatch.database[0].sources[0].reference = 'Art. 145, comma 1';
  const badSource = auditProjectData(mismatch);
  assert.ok(badSource.errors.some(error => error.includes('does not match the answer')));
});

test('strict content audit rejects incomplete bilingual lesson checks', () => {
  const data = cloneData();
  data.course.modules[0].lessons[0].quickChecks.pop();
  data.course.modules[0].lessons[1].summaryAr = '';
  const result = auditProjectData(data);
  assert.ok(result.errors.some(error => error.includes('lesson u1-l1.quickChecks: expected exactly three')));
  assert.ok(result.errors.some(error => error.includes('lesson u1-l2.summaryAr: missing or too short')));
});

test('strict content audit rejects missing or desynchronized lesson-support data', () => {
  const data = cloneData();
  delete data.support.lessons['u1-l1'];
  data.support.lessons['u1-l2'].quick_check[0].answer = 'FALSO';
  const result = auditProjectData(data);
  assert.ok(result.errors.some(error => error.includes('missing record for u1-l1')));
  assert.ok(result.errors.some(error => error.includes('quick_check[0]: does not match the source lesson')));
});
