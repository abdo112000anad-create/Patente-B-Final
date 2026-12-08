'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {createUsageOperations, MAX_DELETE_DAYS_PER_TRANSACTION} = require('../usage-operations');

class FakeFirestore {
  constructor(seed = []) { this.docs = new Map(seed); }
  collection(name) {
    return {doc: id => {
      const path = `${name}/${id}`;
      return {path, collection: child => ({doc: childId => ({path: `${path}/${child}/${childId}`})})};
    }};
  }
  async runTransaction(callback) {
    const writes = new Map();
    const transaction = {
      async get(ref) {
        const value = writes.has(ref.path) ? writes.get(ref.path) : this.docs.get(ref.path);
        return {exists: value !== undefined && value !== null, data: () => value === undefined ? undefined : structuredClone(value)};
      },
      set(ref, value) { writes.set(ref.path, structuredClone(value)); },
      delete(ref) { writes.set(ref.path, null); }
    };
    // Bind transaction reads to the fake store while preserving staged writes.
    transaction.get = async ref => {
      const value = writes.has(ref.path) ? writes.get(ref.path) : this.docs.get(ref.path);
      return {exists: value !== undefined && value !== null, data: () => value === undefined || value === null ? undefined : structuredClone(value)};
    };
    const result = await callback(transaction);
    for (const [path, value] of writes) {
      if (value === null) this.docs.delete(path);
      else this.docs.set(path, value);
    }
    return result;
  }
}

function utcToday() { return new Date().toISOString().slice(0, 10); }
function dayOffset(offset) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - offset);
  return date.toISOString().slice(0, 10);
}

test('quota callable updates only the authenticated UID document and server-selected shared day', async () => {
  const today = utcToday();
  const db = new FakeFirestore();
  const operations = createUsageOperations({db, serverTimestamp: () => 'server-time'});
  const result = await operations.getAiQuota({uid: 'uid-a', type: 'text', consume: true});
  assert.equal(result.userId, 'uid-a');
  assert.equal(result.textCount, 1);
  assert.equal(result.allowed, true);
  assert.equal(db.docs.get(`usage/uid-a`).textCount, 1);
  assert.equal(db.docs.has(`usage_daily/${today}`), true);
  assert.equal(db.docs.has('usage/uid-b'), false);
  assert.equal(db.docs.has('account_deletions/uid-a'), false);
  await assert.rejects(operations.getAiQuota({uid: 'uid-a', type: 'admin', consume: true}), error => error.code === 'invalid-argument');
});

test('deletion subtracts only the UID ledger, preserves shared daily documents, and creates a deletion guard', async () => {
  const today = utcToday();
  const yesterday = dayOffset(1);
  const db = new FakeFirestore([
    [`usage/uid-a`, {userId: 'uid-a', textCount: 2, mediaCount: 1, lastReset: today, dailyContributions: {
      [today]: {textCount: 2, mediaCount: 1, active: true},
      [yesterday]: {textCount: 1, mediaCount: 2, active: true}
    }}],
    ['users/uid-a/progress/state', {payload: {done: ['one']}}],
    ['users/uid-b/progress/state', {payload: {done: ['other']}}],
    [`usage_daily/${today}`, {textCount: 12, mediaCount: 7, activeUserCount: 4, lastReset: today, retained: 'today'}],
    [`usage_daily/${yesterday}`, {textCount: 8, mediaCount: 6, activeUserCount: 3, lastReset: yesterday, retained: 'yesterday'}]
  ]);
  const operations = createUsageOperations({db, serverTimestamp: () => 'server-time'});
  const result = await operations.removeMyUsageContributions({uid: 'uid-a'});
  assert.equal(result.sharedDocumentsDeleted, false);
  assert.equal(db.docs.has('usage/uid-a'), false);
  assert.equal(db.docs.has('users/uid-a/progress/state'), false);
  assert.equal(db.docs.has('users/uid-b/progress/state'), true);
  assert.equal(db.docs.get(`usage_daily/${today}`).textCount, 10);
  assert.equal(db.docs.get(`usage_daily/${today}`).mediaCount, 6);
  assert.equal(db.docs.get(`usage_daily/${today}`).activeUserCount, 3);
  assert.equal(db.docs.get(`usage_daily/${today}`).retained, 'today');
  assert.equal(db.docs.get(`usage_daily/${yesterday}`).textCount, 7);
  assert.equal(db.docs.get(`usage_daily/${yesterday}`).mediaCount, 4);
  assert.equal(db.docs.get(`usage_daily/${yesterday}`).activeUserCount, 2);
  assert.equal(db.docs.has(`usage_daily/${yesterday}`), true);
  assert.deepEqual(db.docs.get('account_deletions/uid-a'), {state: 'deleting', startedAt: 'server-time'});
  await assert.rejects(operations.getAiQuota({uid: 'uid-a'}), error => error.code === 'failed-precondition');
  await operations.removeMyUsageContributions({uid: 'uid-a'});
  assert.equal(db.docs.get(`usage_daily/${today}`).textCount, 10, 'retry must be idempotent');
});

test('legacy current counters are attributed only to their own stored date', async () => {
  const storedDay = dayOffset(2);
  const wrongDay = utcToday();
  const db = new FakeFirestore([
    ['usage/uid-legacy', {userId: 'uid-legacy', textCount: 3, mediaCount: 2, lastReset: storedDay}],
    [`usage_daily/${storedDay}`, {textCount: 9, mediaCount: 5, activeUserCount: 3, lastReset: storedDay}],
    [`usage_daily/${wrongDay}`, {textCount: 50, mediaCount: 40, activeUserCount: 20, lastReset: wrongDay}]
  ]);
  const operations = createUsageOperations({db});
  await operations.removeMyUsageContributions({uid: 'uid-legacy'});
  assert.equal(db.docs.get(`usage_daily/${storedDay}`).textCount, 6);
  assert.equal(db.docs.get(`usage_daily/${storedDay}`).mediaCount, 3);
  assert.equal(db.docs.get(`usage_daily/${wrongDay}`).textCount, 50);
  assert.equal(db.docs.get(`usage_daily/${wrongDay}`).mediaCount, 40);
});

test('long deletion ledger is processed in bounded batches without deleting shared aggregates', async () => {
  const ledger = {};
  const seed = [];
  for (let offset = 0; offset < 450; offset += 1) {
    const day = dayOffset(offset);
    ledger[day] = {textCount: 1, mediaCount: 1, active: true};
    seed.push([`usage_daily/${day}`, {textCount: 3, mediaCount: 4, activeUserCount: 2, lastReset: day}]);
  }
  seed.push(['usage/uid-long', {userId: 'uid-long', lastReset: dayOffset(0), dailyContributions: ledger}]);
  const db = new FakeFirestore(seed);
  const operations = createUsageOperations({db});
  const result = await operations.removeMyUsageContributions({uid: 'uid-long'});
  assert.ok(result.processedDays >= 3);
  assert.equal(MAX_DELETE_DAYS_PER_TRANSACTION, 200);
  assert.equal(db.docs.has('usage/uid-long'), false);
  assert.equal([...db.docs.keys()].filter(path => path.startsWith('usage_daily/')).length, 450);
  for (const day of Object.keys(ledger)) {
    assert.deepEqual(db.docs.get(`usage_daily/${day}`), {textCount: 2, mediaCount: 3, activeUserCount: 1, lastReset: day});
  }
});

test('a mismatched aggregate date is preserved rather than decremented', async () => {
  const day = dayOffset(1);
  const db = new FakeFirestore([
    ['usage/uid-stale', {userId: 'uid-stale', lastReset: day, dailyContributions: {[day]: {textCount: 2, mediaCount: 1, active: true}}}],
    [`usage_daily/${day}`, {textCount: 50, mediaCount: 12, activeUserCount: 9, lastReset: utcToday()}]
  ]);
  const operations = createUsageOperations({db});
  await operations.removeMyUsageContributions({uid: 'uid-stale'});
  assert.deepEqual(db.docs.get(`usage_daily/${day}`), {textCount: 50, mediaCount: 12, activeUserCount: 9, lastReset: utcToday()});
});
