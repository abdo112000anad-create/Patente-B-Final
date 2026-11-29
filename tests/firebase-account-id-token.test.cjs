'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const makeService = async ({token = 'signed.firebase.jwt', tokenError = null} = {}) => {
  const auth = {currentUser: {uid: 'user-a', emailVerified: true}};
  let authListener;
  const requests = [];
  const sdk = {
    onAuthStateChanged: (_auth, listener) => { authListener = listener; listener(auth.currentUser); },
    getIdToken: async current => { requests.push(current.uid); if (tokenError) throw tokenError; return token; }
  };
  const {createAccountService} = await import('../src/firebase-account.mjs');
  const service = createAccountService({
    firebaseConfig: {}, getState: () => ({}), replaceState: () => {}, getContext: () => ({}),
    deps: {auth, db: {}, sdk}
  });
  return {service, auth, requests, updateAuth: next => { auth.currentUser = next; authListener(next); }};
};

test('returns a Firebase ID token only for the currently authenticated account and does not retain it after sign-out', async () => {
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {configurable: true, value: {onLine: false}});
  try {
    const {service, updateAuth, requests} = await makeService();
    assert.equal(await service.getIdTokenForLegalAssistant(), 'signed.firebase.jwt');
    assert.deepEqual(requests, ['user-a']);
    updateAuth(null);
    assert.equal(await service.getIdTokenForLegalAssistant(), null);
    assert.deepEqual(requests, ['user-a']);
  } finally {
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
    else delete globalThis.navigator;
  }
});

test('returns null rather than an empty or failed token and rejects a mismatched current Firebase user', async () => {
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {configurable: true, value: {onLine: false}});
  try {
    const empty = await makeService({token: ''});
    assert.equal(await empty.service.getIdTokenForLegalAssistant(), null);
    const mismatch = await makeService();
    mismatch.auth.currentUser = {uid: 'user-b', emailVerified: true};
    assert.equal(await mismatch.service.getIdTokenForLegalAssistant(), null);
    assert.deepEqual(mismatch.requests, []);

    const broken = await makeService({tokenError: new Error('private token error')});
    assert.equal(await broken.service.getIdTokenForLegalAssistant(), null);
  } finally {
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
    else delete globalThis.navigator;
  }
});
