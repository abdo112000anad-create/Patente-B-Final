'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const databasePath = path.join(__dirname, '..', 'public', 'assets', 'local_legal_database.json');
const records = JSON.parse(fs.readFileSync(databasePath, 'utf8'));
const italianArticles = /\bArt\.\s*(\d+)\b/giu;
const arabicArticles = /(?:للمادة|المادة)\s*(\d+)(?!\d)/gu;
const sourceArticle = /\bArt\.\s*(\d+)\b/iu;
const MIT_HISTORICAL_GUIDANCE_URL = 'https://www.mit.gov.it/comunicazione/news/linee-guida-per-il-trasporto-scolastico-dedicato-scuolabus';
const uniqueSorted = values => [...new Set(values)].sort((a, b) => Number(a) - Number(b));

test('local legal JSON has 36 records with unique positive integer IDs', () => {
  assert.equal(records.length, 36);
  const seenIds = new Set();
  for (const item of records) {
    assert.ok(Number.isSafeInteger(item.id) && item.id > 0, `invalid record ID: ${item.id}`);
    assert.ok(!seenIds.has(item.id), `duplicate record ID: ${item.id}`);
    seenIds.add(item.id);
  }
});

test('bilingual answers include explicit article references matching their documented sources', () => {
  for (const item of records) {
    const itNumbers = [...item.answer_it.matchAll(italianArticles)].map(match => match[1]);
    const arNumbers = [...item.answer_ar.matchAll(arabicArticles)].map(match => match[1]);
    const historicalMitGuidance = item.id === 36 &&
      item.researchStatus === 'verified_historical_guidance_only' &&
      Array.isArray(item.sources) &&
      item.sources.some(source => source.url === MIT_HISTORICAL_GUIDANCE_URL && /2020/u.test(source.reference) && /MIT/iu.test(source.reference)) &&
      /fonte storica/iu.test(item.answer_it) && /مصدر تاريخي/u.test(item.answer_ar);
    if (historicalMitGuidance) {
      assert.equal(itNumbers.length, 0, 'historical MIT guidance must not be assigned an invented article number');
      assert.equal(arNumbers.length, 0, 'historical MIT guidance must not be assigned an invented Arabic article number');
      continue;
    }
    assert.ok(itNumbers.length, `record ${item.id}: Italian answer lacks an Art. citation`);
    assert.ok(arNumbers.length, `record ${item.id}: Arabic answer lacks a المادة citation`);
    assert.deepEqual(uniqueSorted(arNumbers), uniqueSorted(itNumbers),
      `record ${item.id}: Arabic and Italian citations differ`);
    assert.ok(Array.isArray(item.sources) && item.sources.length > 0,
      `record ${item.id}: no documented sources`);
    const sourceNumbers = item.sources.map(source => sourceArticle.exec(source.reference)?.[1] ?? null);
    assert.ok(sourceNumbers.every(number => number !== null && itNumbers.includes(number) && arNumbers.includes(number)),
      `record ${item.id}: answer citation does not match every source reference`);
    assert.deepEqual(uniqueSorted(sourceNumbers), uniqueSorted(itNumbers),
      `record ${item.id}: answers contain an article without a documented source`);
  }
});

test('legal-record questions and answers use the expected closing punctuation', () => {
  for (const item of records) {
    assert.ok(item.question_ar.endsWith('؟') || item.question_ar.endsWith('?'),
      `record ${item.id}: Arabic question lacks a question mark`);
    assert.ok(item.question_it.endsWith('?'),
      `record ${item.id}: Italian question lacks a question mark`);
    assert.ok(item.answer_ar.endsWith('.'),
      `record ${item.id}: Arabic answer lacks a final period`);
    assert.ok(item.answer_it.endsWith('.'),
      `record ${item.id}: Italian answer lacks a final period`);
  }
});

// These checks validate structure, citation format, and punctuation only; they do not establish legal completeness or accuracy.
