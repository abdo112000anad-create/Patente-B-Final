'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

async function makeService({commitError = null, deleteError = null, authTime = null, holdTransactionRead = false, holdTransactionCommit = false} = {}) {
  const user = {uid: 'user-a', email: 'a@example.test', emailVerified: true};
  const auth = {currentUser: user};
  let authListener;
  let deletedUser = null;
  const deletedPaths = [];
  const transactionEvents = [];
  const transactionWrites = [];
  let accountDeletedUid = null;
  let transactionReadStartedResolve;
  let transactionCommitStartedResolve;
  let releaseTransactionRead = () => {};
  let releaseTransactionCommit = () => {};
  const transactionReadStarted = new Promise(resolve => { transactionReadStartedResolve = resolve; });
  const transactionCommitStarted = new Promise(resolve => { transactionCommitStartedResolve = resolve; });
  const transactionReadGate = holdTransactionRead ? new Promise(resolve => { releaseTransactionRead = resolve; }) : Promise.resolve();
  const transactionCommitGate = holdTransactionCommit ? new Promise(resolve => { releaseTransactionCommit = resolve; }) : Promise.resolve();
  const sdk = {
    onAuthStateChanged: (_auth, listener) => { authListener = listener; listener(auth.currentUser); },
    reload: async target => target,
    getIdToken: async () => 'test-token',
    getIdTokenResult: async () => ({authTime: authTime || new Date().toISOString()}),
    serverTimestamp: () => 'server-time',
    doc: (_db, ...parts) => ({path: parts.join('/') }),
    runTransaction: async (_db, callback) => {
      const result = await callback({
        get: async () => {
          transactionEvents.push('transaction-read');
          transactionReadStartedResolve();
          await transactionReadGate;
          return {exists: () => false, data: () => null};
        },
        set: ref => { transactionWrites.push(ref.path); transactionEvents.push('transaction-set'); }
      });
      if (result?.cancelled) transactionEvents.push('transaction-cancelled');
      else {
        transactionCommitStartedResolve();
        await transactionCommitGate;
        transactionEvents.push('transaction-commit');
      }
      return result;
    },
    writeBatch: () => ({
      delete: ref => deletedPaths.push(ref.path),
      commit: async () => { transactionEvents.push('batch-commit'); if (commitError) throw commitError; }
    }),
    deleteUser: async target => { transactionEvents.push('delete-user'); if (deleteError) throw deleteError; deletedUser = target; }
  };
  const {createAccountService} = await import('../src/firebase-account.mjs');
  const service = createAccountService({
    firebaseConfig: {}, getState: () => ({}), replaceState: () => {}, getContext: () => ({}),
    onAccountDeleted: uid => { accountDeletedUid = uid; },
    deps: {auth, db: {}, sdk}
  });
  return {
    service, user, deletedPaths, transactionEvents, transactionWrites,
    transactionReadStarted, transactionCommitStarted, releaseTransactionRead, releaseTransactionCommit,
    get deletedUser() { return deletedUser; }, get accountDeletedUid() { return accountDeletedUid; }, authListener
  };
}

function withNavigator(onLine, run) {
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {configurable: true, value: {onLine}});
  return Promise.resolve().then(run).finally(() => {
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
    else delete globalThis.navigator;
  });
}
const withOfflineNavigator = run => withNavigator(false, run);
const withOnlineNavigator = run => withNavigator(true, run);
const nextTurn = () => new Promise(resolve => setImmediate(resolve));

test('account deletion atomically removes user progress and the UID-scoped quota document, not shared daily totals', async () => {
  await withOfflineNavigator(async () => {
    const context = await makeService();
    await context.service.deleteAccount();
    assert.deepEqual(context.deletedPaths.sort(), ['usage/user-a', 'users/user-a/progress/state']);
    assert.equal(context.deletedUser, context.user);
    assert.equal(context.accountDeletedUid, 'user-a');
  });
});

test('account deletion keeps the Firebase account when the atomic data-delete batch fails', async () => {
  await withOfflineNavigator(async () => {
    const context = await makeService({commitError: Object.assign(new Error('permission denied'), {code: 'permission-denied'})});
    await assert.rejects(context.service.deleteAccount(), /صلاحيات الحساب/u);
    assert.deepEqual(context.deletedPaths.sort(), ['usage/user-a', 'users/user-a/progress/state']);
    assert.equal(context.deletedUser, null);
    assert.equal(context.accountDeletedUid, null);
  });
});

test('deletion lock prevents an in-flight sync transaction from writing after deletion starts', {timeout: 5000}, async () => {
  await withOnlineNavigator(async () => {
    const context = await makeService({holdTransactionRead: true});
    await context.transactionReadStarted;
    const deletion = context.service.deleteAccount();
    await nextTurn();
    assert.equal(context.transactionEvents.includes('batch-commit'), false);
    context.releaseTransactionRead();
    await deletion;
    assert.deepEqual(context.transactionWrites, []);
    assert.deepEqual(context.transactionEvents, ['transaction-read', 'transaction-cancelled', 'batch-commit', 'delete-user']);
    assert.equal(context.accountDeletedUid, 'user-a');
  });
});

test('deletion waits for a sync transaction already submitted before deleting its cloud document', {timeout: 5000}, async () => {
  await withOnlineNavigator(async () => {
    const context = await makeService({holdTransactionCommit: true});
    await context.transactionCommitStarted;
    const deletion = context.service.deleteAccount();
    await nextTurn();
    assert.equal(context.transactionEvents.includes('batch-commit'), false);
    context.releaseTransactionCommit();
    await deletion;
    assert.equal(context.transactionWrites.length, 1);
    assert.ok(context.transactionEvents.indexOf('transaction-commit') < context.transactionEvents.indexOf('batch-commit'));
    assert.equal(context.transactionEvents.at(-1), 'delete-user');
  });
});

test('deletion refuses a stale authTime before removing any data', async () => {
  await withOfflineNavigator(async () => {
    const context = await makeService({authTime: new Date(Date.now() - 6 * 60_000).toISOString()});
    await assert.rejects(context.service.deleteAccount(), /سجّل الدخول مجددًا/u);
    assert.deepEqual(context.deletedPaths, []);
    assert.equal(context.deletedUser, null);
    assert.equal(context.accountDeletedUid, null);
  });
});

test('failed Firebase Auth deletion reports accurately that cloud data deletion already happened', async () => {
  await withOfflineNavigator(async () => {
    const context = await makeService({deleteError: Object.assign(new Error('recent login required'), {code: 'auth/requires-recent-login'})});
    await assert.rejects(context.service.deleteAccount(), /حُذفت بيانات الحساب من الخادم، لكن تعذر حذف تسجيل الدخول/u);
    assert.deepEqual(context.deletedPaths.sort(), ['usage/user-a', 'users/user-a/progress/state']);
    assert.equal(context.deletedUser, null);
    assert.equal(context.accountDeletedUid, null);
  });
});
