'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {initializeTestEnvironment} = require('@firebase/rules-unit-testing');
const {initializeApp, deleteApp} = require('firebase/app');
const {getFirestore, connectFirestoreEmulator, doc, getDoc, setDoc, deleteDoc, serverTimestamp} = require('firebase/firestore/lite');
const {doc: adminDoc, getDoc: adminGetDoc, setDoc: adminSetDoc} = require('firebase/firestore');

const projectId = 'demo-patente-b-lite-integration';
const rules = fs.readFileSync(path.join(__dirname, '..', '..', 'firestore.rules'), 'utf8');

test('Firestore Lite syncs owner progress and deletes only that UID usage under actual rules', async () => {
  const address = process.env.FIRESTORE_EMULATOR_HOST;
  assert.ok(address, 'Run with firebase emulators:exec --only firestore');
  const [host, port] = address.split(':');
  const env = await initializeTestEnvironment({projectId, firestore: {rules}});
  const app = initializeApp({projectId, apiKey: 'demo-key'}, 'patente-lite-emulator');
  try {
    const db = getFirestore(app);
    connectFirestoreEmulator(db, host, Number(port), {mockUserToken: {sub: 'uid-lite', user_id: 'uid-lite'}});
    const ref = doc(db, 'users', 'uid-lite', 'progress', 'state');
    const ownUsage = doc(db, 'usage', 'uid-lite');
    const otherUsage = doc(db, 'usage', 'uid-other');
    const sharedUsage = doc(db, 'usage_daily', '2026-12-08');
    const payload1 = JSON.stringify({done: ['lesson-1']});
    const payload2 = JSON.stringify({done: ['lesson-1', 'lesson-2']});

    await setDoc(ref, {payload: payload1, updatedAt: serverTimestamp()});
    let snap = await getDoc(ref);
    assert.equal(snap.exists(), true);
    assert.equal(snap.data().payload, payload1);
    assert.deepEqual(JSON.parse(snap.data().payload), {done: ['lesson-1']});
    assert.ok(snap.data().updatedAt);

    await setDoc(ref, {payload: payload2, updatedAt: serverTimestamp()});
    snap = await getDoc(ref);
    assert.equal(snap.data().payload, payload2);
    assert.deepEqual(JSON.parse(snap.data().payload), {done: ['lesson-1', 'lesson-2']});
    await assert.rejects(setDoc(doc(db, 'users', 'uid-other', 'progress', 'state'), {payload: '{}', updatedAt: serverTimestamp()}), /permission|PERMISSION_DENIED/i);

    await env.withSecurityRulesDisabled(async context => {
      const admin = context.firestore();
      await adminSetDoc(adminDoc(admin, 'usage/uid-lite'), {uid: 'uid-lite', textCount: 2, mediaCount: 1});
      await adminSetDoc(adminDoc(admin, 'usage/uid-other'), {uid: 'uid-other', textCount: 5, mediaCount: 2});
      await adminSetDoc(adminDoc(admin, 'usage_daily/2026-12-08'), {textCount: 9, activeUserCount: 3});
    });
    const ownUsageSnapshot = await getDoc(ownUsage);
    assert.deepEqual(ownUsageSnapshot.data(), {uid: 'uid-lite', textCount: 2, mediaCount: 1});
    await assert.rejects(setDoc(ownUsage, {uid: 'uid-lite', textCount: 99}), /permission|PERMISSION_DENIED/i);
    await assert.rejects(getDoc(otherUsage), /permission|PERMISSION_DENIED/i);
    await assert.rejects(deleteDoc(otherUsage), /permission|PERMISSION_DENIED/i);
    await assert.rejects(deleteDoc(sharedUsage), /permission|PERMISSION_DENIED/i);
    await deleteDoc(ownUsage);
    await deleteDoc(ref);
    assert.equal((await getDoc(ref)).exists(), false);

    await env.withSecurityRulesDisabled(async context => {
      const admin = context.firestore();
      assert.equal((await adminGetDoc(adminDoc(admin, 'usage/uid-lite'))).exists(), false);
      assert.deepEqual((await adminGetDoc(adminDoc(admin, 'usage/uid-other'))).data(), {uid: 'uid-other', textCount: 5, mediaCount: 2});
      assert.deepEqual((await adminGetDoc(adminDoc(admin, 'usage_daily/2026-12-08'))).data(), {textCount: 9, activeUserCount: 3});
    });
  } finally {
    await deleteApp(app);
    await env.cleanup();
  }
});
