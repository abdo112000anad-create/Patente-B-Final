'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {initializeTestEnvironment, assertFails, assertSucceeds} = require('@firebase/rules-unit-testing');
const {doc, getDoc, setDoc, deleteDoc, serverTimestamp} = require('firebase/firestore');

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

test('bounded valid JSON object string is accepted', async () => {
  const db = env.authenticatedContext('json-valid-owner').firestore();
  const payload = JSON.stringify({done: ['lesson-1']});
  assert.ok(payload.length < 900000);
  await assertSucceeds(setDoc(doc(db, 'users/json-valid-owner/progress/state'), {payload, updatedAt: serverTimestamp()}));
});

test('plain text without object delimiters is rejected', async () => {
  const db = env.authenticatedContext('json-invalid-owner').firestore();
  await assertFails(setDoc(doc(db, 'users/json-invalid-owner/progress/state'), {payload: 'plain text', updatedAt: serverTimestamp()}));
});

test('shape-only check does not validate JSON syntax: malformed braced input still passes', async () => {
  const db = env.authenticatedContext('json-gap-owner').firestore();
  const payload = '{broken}';
  assert.throws(() => JSON.parse(payload));
  await assertSucceeds(setDoc(doc(db, 'users/json-gap-owner/progress/state'), {payload, updatedAt: serverTimestamp()}));
});

test('an owner can sync a bounded JSON-string progress payload in their own UID path', async () => {
  const ownerDb = env.authenticatedContext('uid-a').firestore();
  const ownProgress = doc(ownerDb, 'users/uid-a/progress/state');
  const firstPayload = JSON.stringify({done: ['lesson-1']});
  const nextPayload = JSON.stringify({done: ['lesson-1', 'lesson-2']});

  await assertSucceeds(setDoc(ownProgress, {payload: firstPayload, updatedAt: serverTimestamp()}));
  assert.equal((await getDoc(ownProgress)).data().payload, firstPayload);
  await assertSucceeds(setDoc(ownProgress, {payload: nextPayload, updatedAt: serverTimestamp()}));
  assert.equal((await getDoc(ownProgress)).data().payload, nextPayload);
  await assertSucceeds(deleteDoc(ownProgress));
});

test('progress writes reject objects, extra fields, missing server timestamps, and oversized payloads', async () => {
  const ownerDb = env.authenticatedContext('uid-a').firestore();
  const ref = doc(ownerDb, 'users/uid-a/progress/state');

  await assertFails(setDoc(ref, {payload: {done: ['lesson-1']}, updatedAt: serverTimestamp()}));
  await assertFails(setDoc(ref, {payload: '{}', updatedAt: serverTimestamp(), extra: true}));
  await assertFails(setDoc(ref, {payload: '{}'}));
  await assertFails(setDoc(ref, {payload: 'x'.repeat(900000), updatedAt: serverTimestamp()}));
});

test('even the owner cannot access a different progress document', async () => {
  const ownerDb = env.authenticatedContext('uid-a').firestore();
  const otherProgress = doc(ownerDb, 'users/uid-a/progress/other');
  await assertFails(getDoc(otherProgress));
  await assertFails(setDoc(otherProgress, {payload: '{}', updatedAt: serverTimestamp()}));
  await assertFails(deleteDoc(otherProgress));
});

test('an owner may read and delete only their own usage document; client writes and shared aggregates stay blocked', async () => {
  const ownerDb = env.authenticatedContext('uid-a').firestore();
  const otherDb = env.authenticatedContext('uid-b').firestore();
  const sharedPath = 'usage_daily/2026-12-08';
  await env.withSecurityRulesDisabled(async context => {
    const admin = context.firestore();
    await setDoc(doc(admin, 'users/uid-a/progress/state'), {payload: JSON.stringify({done: ['private-a']}), updatedAt: new Date()});
    await setDoc(doc(admin, 'users/uid-b/progress/state'), {payload: JSON.stringify({done: ['private-b']}), updatedAt: new Date()});
    await setDoc(doc(admin, 'usage/uid-a'), {uid: 'uid-a', textCount: 2});
    await setDoc(doc(admin, 'usage/uid-b'), {uid: 'uid-b', textCount: 5});
    await setDoc(doc(admin, sharedPath), {textCount: 9, mediaCount: 2, activeUserCount: 3});
    await setDoc(doc(admin, 'account_deletions/uid-a'), {pending: true});
  });

  await assertFails(getDoc(doc(otherDb, 'users/uid-a/progress/state')));
  await assertFails(setDoc(doc(otherDb, 'users/uid-a/progress/state'), {payload: JSON.stringify({done: ['tampered']}), updatedAt: serverTimestamp()}));
  await assertFails(deleteDoc(doc(otherDb, 'users/uid-a/progress/state')));

  const ownUsage = await getDoc(doc(ownerDb, 'usage/uid-a'));
  assert.deepEqual(ownUsage.data(), {uid: 'uid-a', textCount: 2});
  await assertFails(setDoc(doc(ownerDb, 'usage/uid-a'), {uid: 'uid-a', textCount: 99}));
  await assertFails(getDoc(doc(ownerDb, 'usage/uid-b')));
  await assertFails(deleteDoc(doc(ownerDb, 'usage/uid-b')));
  await assertFails(getDoc(doc(otherDb, 'usage/uid-a')));
  await assertFails(setDoc(doc(otherDb, 'usage/uid-a'), {uid: 'uid-a', textCount: 99}));
  await assertFails(deleteDoc(doc(otherDb, 'usage/uid-a')));
  await assertFails(deleteDoc(doc(ownerDb, 'account_deletions/uid-a')));

  for (const clientDb of [ownerDb, otherDb]) {
    await assertFails(getDoc(doc(clientDb, sharedPath)));
    await assertFails(setDoc(doc(clientDb, sharedPath), {textCount: 0}));
    await assertFails(deleteDoc(doc(clientDb, sharedPath)));
    await assertFails(getDoc(doc(clientDb, 'settings/global')));
  }

  await assertSucceeds(deleteDoc(doc(ownerDb, 'usage/uid-a')));
  await env.withSecurityRulesDisabled(async context => {
    const admin = context.firestore();
    assert.equal((await getDoc(doc(admin, 'usage/uid-a'))).exists(), false);
    assert.deepEqual((await getDoc(doc(admin, 'usage/uid-b'))).data(), {uid: 'uid-b', textCount: 5});
    assert.deepEqual((await getDoc(doc(admin, sharedPath))).data(), {textCount: 9, mediaCount: 2, activeUserCount: 3});
  });
});

test('unauthenticated clients cannot read or write user or usage data', async () => {
  const guestDb = env.unauthenticatedContext().firestore();
  const ownPath = doc(guestDb, 'users/uid-a/progress/state');
  await assertFails(getDoc(ownPath));
  await assertFails(setDoc(ownPath, {payload: JSON.stringify({done: ['guest']}), updatedAt: serverTimestamp()}));
  await assertFails(deleteDoc(ownPath));
  await assertFails(deleteDoc(doc(guestDb, 'usage/uid-a')));
});
