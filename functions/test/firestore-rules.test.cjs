'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {initializeTestEnvironment, assertFails, assertSucceeds} = require('@firebase/rules-unit-testing');
const {doc, getDoc, setDoc, deleteDoc} = require('firebase/firestore');

const rules = fs.readFileSync(path.join(__dirname, '..', '..', 'firestore.rules'), 'utf8');
let env;

test.before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-patente-b-firestore-rules',
    firestore: {rules}
  });
});

test.after(async () => {
  if (env) await env.cleanup();
});

test('owners can read, create, update, and delete only their own user documents', async () => {
  const ownerDb = env.authenticatedContext('uid-a').firestore();
  const otherDb = env.authenticatedContext('uid-b').firestore();
  const ownProgress = doc(ownerDb, 'users/uid-a/progress/state');
  const otherProgress = doc(otherDb, 'users/uid-a/progress/state');
  await assertSucceeds(setDoc(ownProgress, {payload: {done: ['lesson-1']}}));
  await assertSucceeds(getDoc(ownProgress));
  await assertFails(getDoc(otherProgress));
  await assertFails(setDoc(otherProgress, {payload: {done: ['tampered']}}));
  await assertFails(deleteDoc(otherProgress));
  await assertSucceeds(deleteDoc(ownProgress));
});

test('an authenticated non-owner cannot read, create, update, or delete shared usage totals', async () => {
  const ownerDb = env.authenticatedContext('uid-a').firestore();
  const otherDb = env.authenticatedContext('uid-b').firestore();
  await env.withSecurityRulesDisabled(async context => {
    const admin = context.firestore();
    await setDoc(doc(admin, 'usage_daily/2026-12-07'), {textCount: 9, mediaCount: 2, activeUserCount: 3, lastReset: '2026-12-07'});
    await setDoc(doc(admin, 'usage/uid-a'), {userId: 'uid-a', textCount: 2});
  });
  for (const clientDb of [ownerDb, otherDb]) {
    await assertFails(getDoc(doc(clientDb, 'usage_daily/2026-12-07')));
    await assertFails(setDoc(doc(clientDb, 'usage_daily/2026-12-08'), {textCount: 1, lastReset: '2026-12-08'}));
    await assertFails(setDoc(doc(clientDb, 'usage_daily/2026-12-07'), {textCount: 0}));
    await assertFails(deleteDoc(doc(clientDb, 'usage_daily/2026-12-07')));
    await assertFails(getDoc(doc(clientDb, 'usage/uid-a')));
    await assertFails(setDoc(doc(clientDb, 'usage/uid-a'), {textCount: 999999}));
  }
  await env.withSecurityRulesDisabled(async context => {
    const admin = context.firestore();
    const stillThere = await getDoc(doc(admin, 'usage_daily/2026-12-07'));
    assert.equal(stillThere.data().textCount, 9);
  });
  await env.clearFirestore();
});

test('clients cannot read or forge deletion tombstones', async () => {
  const dbA = env.authenticatedContext('uid-a').firestore();
  await assertFails(getDoc(doc(dbA, 'account_deletions/uid-a')));
  await assertFails(setDoc(doc(dbA, 'account_deletions/uid-a'), {state: 'deleted'}));
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'account_deletions/uid-a'), {state: 'deleting'});
  });
  const progress = doc(dbA, 'users/uid-a/progress/state');
  await assertFails(getDoc(progress));
  await assertFails(setDoc(progress, {payload: {done: ['during-delete']}}));
  await assertFails(deleteDoc(progress));
});
