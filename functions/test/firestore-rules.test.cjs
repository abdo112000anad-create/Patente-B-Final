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

test('a signed-in owner can read, create, update, and delete documents beneath their UID', async () => {
  const ownerDb = env.authenticatedContext('uid-a').firestore();
  const ownProgress = doc(ownerDb, 'users/uid-a/progress/state');
  await assertSucceeds(setDoc(ownProgress, {payload: {done: ['lesson-1']}}));
  await assertSucceeds(getDoc(ownProgress));
  await assertSucceeds(setDoc(ownProgress, {payload: {done: ['lesson-1', 'lesson-2']}}));
  await assertSucceeds(deleteDoc(ownProgress));
});

test('an authenticated user cannot access another UID or any non-users collection', async () => {
  const ownerDb = env.authenticatedContext('uid-a').firestore();
  const otherDb = env.authenticatedContext('uid-b').firestore();
  const forbiddenPaths = [
    'usage_daily/2026-12-08',
    'usage/uid-a',
    'account_deletions/uid-a',
    'settings/global'
  ];
  await env.withSecurityRulesDisabled(async context => {
    const admin = context.firestore();
    await setDoc(doc(admin, 'users/uid-a/progress/state'), {payload: {done: ['private']}});
    await setDoc(doc(admin, 'usage_daily/2026-12-08'), {textCount: 9, mediaCount: 2, activeUserCount: 3});
    await setDoc(doc(admin, 'usage/uid-a'), {textCount: 2});
  });
  await assertFails(getDoc(doc(otherDb, 'users/uid-a/progress/state')));
  await assertFails(setDoc(doc(otherDb, 'users/uid-a/progress/state'), {payload: {done: ['tampered']}}));
  await assertFails(deleteDoc(doc(otherDb, 'users/uid-a/progress/state')));
  for (const clientDb of [ownerDb, otherDb]) {
    for (const pathName of forbiddenPaths) {
      await assertFails(getDoc(doc(clientDb, pathName)));
      await assertFails(setDoc(doc(clientDb, pathName), {attempt: true}));
      await assertFails(deleteDoc(doc(clientDb, pathName)));
    }
  }
  await env.withSecurityRulesDisabled(async context => {
    const admin = context.firestore();
    assert.equal((await getDoc(doc(admin, 'usage_daily/2026-12-08'))).data().textCount, 9);
    assert.equal((await getDoc(doc(admin, 'usage/uid-a'))).data().textCount, 2);
  });
});

test('unauthenticated clients cannot read or write user data', async () => {
  const guestDb = env.unauthenticatedContext().firestore();
  const ownPath = doc(guestDb, 'users/uid-a/progress/state');
  await assertFails(getDoc(ownPath));
  await assertFails(setDoc(ownPath, {payload: {done: ['guest']}}));
  await assertFails(deleteDoc(ownPath));
});
