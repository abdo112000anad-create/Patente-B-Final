'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {initializeTestEnvironment} = require('@firebase/rules-unit-testing');
const {initializeApp, deleteApp} = require('firebase/app');
const {getFirestore, connectFirestoreEmulator, doc, getDoc, setDoc, deleteDoc, serverTimestamp} = require('firebase/firestore/lite');

const projectId = 'demo-patente-b-lite-integration';
const rules = fs.readFileSync(path.join(__dirname, '..', '..', 'firestore.rules'), 'utf8');

test('Firestore Lite can write, read and delete owner progress under the actual rules', async () => {
  const address = process.env.FIRESTORE_EMULATOR_HOST;
  assert.ok(address, 'Run with firebase emulators:exec --only firestore');
  const [host, port] = address.split(':');
  const env = await initializeTestEnvironment({projectId, firestore: {rules}});
  const app = initializeApp({projectId, apiKey: 'demo-key'}, 'patente-lite-emulator');
  try {
    const db = getFirestore(app);
    connectFirestoreEmulator(db, host, Number(port), {mockUserToken: {sub: 'uid-lite', user_id: 'uid-lite'}});
    const ref = doc(db, 'users', 'uid-lite', 'progress', 'state');
    await setDoc(ref, {payload: {done: ['lesson-1']}, updatedAt: serverTimestamp()});
    const snap = await getDoc(ref);
    assert.equal(snap.exists(), true);
    assert.deepEqual(snap.data().payload, {done: ['lesson-1']});
    assert.ok(snap.data().updatedAt);
    await assert.rejects(setDoc(doc(db, 'users', 'uid-other', 'progress', 'state'), {payload: {done: []}}), /permission|PERMISSION_DENIED/i);
    await deleteDoc(ref);
    assert.equal((await getDoc(ref)).exists(), false);
  } finally {
    await deleteApp(app);
    await env.cleanup();
  }
});
