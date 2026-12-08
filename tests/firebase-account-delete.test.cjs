'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

function todayKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

async function makeService({commitError = null, deleteError = null, removeUsageError = null, authTime = null, holdTransactionRead = false, holdTransactionCommit = false, localDeleteResult = true, seedProgress = true} = {}) {
  const today = todayKey();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
  const user = {uid: 'user-a', email: 'a@example.test', emailVerified: true};
  const auth = {currentUser: user};
  let authListener;
  let deletedUser = null;
  const deletedPaths = [];
  const transactionEvents = [];
  const transactionWrites = [];
  const transactionWriteCounts = [];
  const usageFunctionCalls = [];
  const docs = new Map([
    ...(seedProgress ? [['users/user-a/progress/state', {payload: {completedLessons: ['u1-l1']}}]] : []),
    ['usage/user-a', {userId: 'user-a', textCount: 2, mediaCount: 1, lastReset: today, dailyContributions: {
      [today]: {textCount: 2, mediaCount: 1, active: true},
      [yesterdayKey]: {textCount: 1, mediaCount: 2, active: true}
    }}],
    [`usage_daily/${today}`, {textCount: 12, mediaCount: 7, activeUserCount: 4, lastReset: today, untouched: 'kept'}],
    [`usage_daily/${yesterdayKey}`, {textCount: 8, mediaCount: 6, activeUserCount: 3, lastReset: yesterdayKey, untouched: 'kept'}]
  ]);
  let transactionReadStartedResolve;
  let transactionCommitStartedResolve;
  let releaseTransactionRead = () => {};
  let releaseTransactionCommit = () => {};
  const transactionReadStarted = new Promise(resolve => { transactionReadStartedResolve = resolve; });
  const transactionCommitStarted = new Promise(resolve => { transactionCommitStartedResolve = resolve; });
  const transactionReadGate = holdTransactionRead ? new Promise(resolve => { releaseTransactionRead = resolve; }) : Promise.resolve();
  const transactionCommitGate = holdTransactionCommit ? new Promise(resolve => { releaseTransactionCommit = resolve; }) : Promise.resolve();
  const clone = value => value === undefined ? undefined : structuredClone(value);
  const sdk = {
    onAuthStateChanged: (_auth, listener) => { authListener = listener; listener(auth.currentUser); },
    reload: async target => target,
    getIdToken: async () => 'test-token',
    getIdTokenResult: async () => ({authTime: authTime || new Date().toISOString()}),
    serverTimestamp: () => 'server-time',
    doc: (_db, ...parts) => ({path: parts.join('/') }),
    runTransaction: async (_db, callback) => {
      const writes = [];
      const result = await callback({
        get: async ref => {
          transactionEvents.push(`transaction-read:${ref.path}`);
          transactionReadStartedResolve();
          await transactionReadGate;
          const value = docs.get(ref.path);
          return {exists: () => value !== undefined, data: () => clone(value)};
        },
        set: (ref, value) => { writes.push({kind: 'set', path: ref.path, value: clone(value)}); transactionWrites.push(ref.path); transactionEvents.push(`transaction-set:${ref.path}`); },
        delete: ref => { writes.push({kind: 'delete', path: ref.path}); deletedPaths.push(ref.path); transactionEvents.push(`transaction-delete:${ref.path}`); }
      });
      transactionWriteCounts.push(writes.length);
      if (result?.cancelled) transactionEvents.push('transaction-cancelled');
      else {
        transactionCommitStartedResolve();
        await transactionCommitGate;
        if (commitError) throw commitError;
        for (const write of writes) {
          if (write.kind === 'delete') docs.delete(write.path);
          else docs.set(write.path, write.value);
        }
        transactionEvents.push('transaction-commit');
      }
      return result;
    },
    deleteUser: async target => { transactionEvents.push('delete-user'); if (deleteError) throw deleteError; deletedUser = target; auth.currentUser = null; authListener?.(null); }
  };
  const removeUsageContributions = async uid => {
    usageFunctionCalls.push(uid);
    transactionEvents.push('remove-usage-function');
    if (removeUsageError) throw removeUsageError;
    const quota = docs.get(`usage/${uid}`);
    const ledger = quota?.dailyContributions && typeof quota.dailyContributions === 'object' ? {...quota.dailyContributions} : {};
    if (quota?.lastReset && !Object.hasOwn(ledger, quota.lastReset)) ledger[quota.lastReset] = {textCount: quota.textCount, mediaCount: quota.mediaCount, active: true};
    for (const [day, contribution] of Object.entries(ledger)) {
      if (!/^\d{4}-\d{2}-\d{2}$/u.test(day) || !contribution || contribution.removed === true) continue;
      const totals = docs.get(`usage_daily/${day}`);
      if (totals && totals.lastReset === day) {
        docs.set(`usage_daily/${day}`, {
          ...totals,
          textCount: Math.max(0, (Number(totals.textCount) || 0) - (Number(contribution.textCount) || 0)),
          mediaCount: Math.max(0, (Number(totals.mediaCount) || 0) - (Number(contribution.mediaCount) || 0)),
          activeUserCount: Math.max(0, (Number(totals.activeUserCount) || 0) - (contribution.active === true ? 1 : 0))
        });
      }
    }
    docs.delete(`usage/${uid}`);
    docs.delete(`users/${uid}/progress/state`);
  };
  const {createAccountService} = await import('../src/firebase-account.mjs');
  const service = createAccountService({
    firebaseConfig: {}, getState: () => ({}), replaceState: () => {}, getContext: () => ({}),
    onAccountDeleted: () => localDeleteResult,
    deps: {auth, db: {}, sdk, removeUsageContributions}
  });
  let latestStatus=null;
  service.subscribe(status=>{latestStatus=status;});
  return {
    service, user, deletedPaths, transactionEvents, transactionWrites, transactionWriteCounts, usageFunctionCalls, docs,
    transactionReadStarted, transactionCommitStarted, releaseTransactionRead, releaseTransactionCommit,
    get deletedUser() { return deletedUser; },
    get latestStatus() { return latestStatus; }
  };
}

function withEnvironment(onLine, run, {storageThrows = false} = {}) {
  const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const values = new Map();
  const storage = {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem: (key, value) => { if (storageThrows) throw new Error('storage unavailable'); values.set(key, String(value)); },
    removeItem: key => values.delete(key)
  };
  Object.defineProperty(globalThis, 'navigator', {configurable: true, value: {onLine}});
  Object.defineProperty(globalThis, 'localStorage', {configurable: true, value: storage});
  return Promise.resolve().then(run).finally(() => {
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
    else delete globalThis.navigator;
    if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
    else delete globalThis.localStorage;
  });
}
const withOffline = run => withEnvironment(false, run);
const withOnline = run => withEnvironment(true, run);
const nextTurn = () => new Promise(resolve => setImmediate(resolve));

test('deletion delegates shared usage cleanup and progress deletion to the trusted callable', async () => {
  await withOffline(async () => {
    const context = await makeService();
    const today = todayKey();
    const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
    await context.service.deleteAccount();
    assert.equal(context.docs.has('users/user-a/progress/state'), false);
    assert.equal(context.docs.has('usage/user-a'), false);
    assert.deepEqual(context.docs.get(`usage_daily/${today}`), {textCount: 10, mediaCount: 6, activeUserCount: 3, lastReset: today, untouched: 'kept'});
    assert.deepEqual(context.docs.get(`usage_daily/${yesterdayKey}`), {textCount: 7, mediaCount: 4, activeUserCount: 2, lastReset: yesterdayKey, untouched: 'kept'});
    assert.deepEqual(context.deletedPaths, []);
    assert.deepEqual(context.usageFunctionCalls, ['user-a']);
    assert.equal(context.transactionEvents.includes('transaction-read:usage_daily/' + today), false);
    assert.ok(context.transactionEvents.indexOf('remove-usage-function') < context.transactionEvents.lastIndexOf('delete-user'));
    assert.equal(context.deletedUser, context.user);
  });
});

test('legacy migration subtracts only the current-day UID counts and leaves other shared users intact', async () => {
  await withOffline(async () => {
    const context = await makeService();
    const yesterday = new Date(); yesterday.setDate(yesterday.getDate() - 1);
    const yesterdayKey = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(yesterday.getDate()).padStart(2, '0')}`;
    context.docs.set('usage/user-a', {userId: 'user-a', textCount: 2, mediaCount: 1, lastReset: todayKey()});
    await context.service.deleteAccount();
    assert.equal(context.docs.get(`usage_daily/${todayKey()}`).textCount, 10);
    assert.equal(context.docs.get(`usage_daily/${todayKey()}`).mediaCount, 6);
    assert.equal(context.docs.get(`usage_daily/${todayKey()}`).activeUserCount, 3);
    assert.deepEqual(context.docs.get(`usage_daily/${yesterdayKey}`), {textCount: 8, mediaCount: 6, activeUserCount: 3, lastReset: yesterdayKey, untouched: 'kept'});
  });
});

test('client delegates long history cleanup and never opens usage_daily transactions', async () => {
  await withOffline(async () => {
    const context = await makeService();
    const ledger = {};
    for (let offset = 0; offset < 550; offset++) {
      const date = new Date(); date.setDate(date.getDate() - offset);
      const day = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      ledger[day] = {textCount: 1, mediaCount: 1, active: true};
      context.docs.set(`usage_daily/${day}`, {textCount: 3, mediaCount: 4, activeUserCount: 2, lastReset: day, shared: 'kept'});
    }
    context.docs.set('usage/user-a', {userId: 'user-a', lastReset: todayKey(), dailyContributions: ledger});
    await context.service.deleteAccount();
    assert.equal(context.docs.has('usage/user-a'), false);
    assert.ok(context.transactionWriteCounts.every(count => count <= 2), `writes per transaction: ${context.transactionWriteCounts.join(',')}`);
    assert.deepEqual(context.usageFunctionCalls, ['user-a']);
    assert.equal(context.transactionEvents.some(event => event.includes('usage_daily/')), false);
    const dailyDocs = [...context.docs.entries()].filter(([path]) => path.startsWith('usage_daily/'));
    assert.equal(dailyDocs.length, 550);
    for (const [, totals] of dailyDocs) assert.deepEqual(totals, {textCount: 2, mediaCount: 3, activeUserCount: 1, lastReset: totals.lastReset, shared: 'kept'});
  });
});

test('callable failure leaves account records untouched and never falls back to client writes', async () => {
  await withOffline(async () => {
    const context = await makeService({removeUsageError: Object.assign(new Error('server unavailable'), {code: 'permission-denied'})});
    await assert.rejects(context.service.deleteAccount(), /صلاحيات الحساب/u);
    assert.equal(context.docs.has('users/user-a/progress/state'), true);
    assert.equal(context.docs.has('usage/user-a'), true);
    assert.equal(context.docs.get(`usage_daily/${todayKey()}`).textCount, 12);
    assert.equal(context.deletedUser, null);
    assert.equal(context.transactionEvents.some(event => event.startsWith('transaction-')), false);
    assert.deepEqual(context.usageFunctionCalls, ['user-a']);
  });
});

test('persistent local deletion guard must be writable before any cloud deletion starts', async () => {
  await withEnvironment(false, async () => {
    const context = await makeService();
    await assert.rejects(context.service.deleteAccount(), /تعذر حذف الحساب|تعذر إكمال حذف الحساب/u);
    assert.equal(context.transactionEvents.some(event => event.startsWith('transaction-read:')), false);
    assert.equal(context.deletedUser, null);
    assert.equal(context.docs.has('users/user-a/progress/state'), true);
  }, {storageThrows: true});
});

test('deletion lock prevents an in-flight sync transaction from writing after deletion starts', {timeout: 5000}, async () => {
  await withOnline(async () => {
    const context = await makeService({holdTransactionRead: true});
    await context.transactionReadStarted;
    const deletion = context.service.deleteAccount();
    await nextTurn();
    context.releaseTransactionRead();
    await deletion;
    assert.equal(context.transactionWrites.filter(path => path === 'users/user-a/progress/state').length, 0);
    assert.ok(context.transactionEvents.indexOf('transaction-cancelled') < context.transactionEvents.indexOf('remove-usage-function'));
  });
});

test('deletion waits for a sync transaction already submitted before cleaning its cloud document', {timeout: 5000}, async () => {
  await withOnline(async () => {
    const context = await makeService({holdTransactionCommit: true, seedProgress: false});
    const started = await Promise.race([context.transactionCommitStarted.then(() => true), new Promise(resolve => setTimeout(() => resolve(false), 500))]);
    assert.equal(started, true, `sync never reached commit: ${JSON.stringify(context.transactionEvents)}`);
    const deletion = context.service.deleteAccount();
    await nextTurn();
    context.releaseTransactionCommit();
    await deletion;
    const syncWrite = context.transactionEvents.indexOf('transaction-set:users/user-a/progress/state');
    const cleanupWrite = context.transactionEvents.indexOf('remove-usage-function');
    assert.ok(syncWrite >= 0 && cleanupWrite > syncWrite);
    assert.ok(context.transactionEvents.indexOf('transaction-commit') < context.transactionEvents.lastIndexOf('delete-user'));
  });
});

test('stale authTime refuses deletion before setting a persistent guard or touching data', async () => {
  await withOffline(async () => {
    const context = await makeService({authTime: new Date(Date.now() - 6 * 60_000).toISOString()});
    await assert.rejects(context.service.deleteAccount(), /سجّل الدخول مجددًا/u);
    assert.equal(context.transactionEvents.some(event => event.startsWith('transaction-read:')), false);
    assert.equal(context.deletedUser, null);
    assert.equal(context.docs.has('users/user-a/progress/state'), true);
  });
});

test('failed Firebase Auth deletion preserves local state and blocks future progress sync after cloud cleanup', async () => {
  await withOffline(async () => {
    const context = await makeService({deleteError: Object.assign(new Error('recent login required'), {code: 'auth/requires-recent-login'})});
    await assert.rejects(context.service.deleteAccount(), /حُذفت بيانات الحساب السحابية، لكن تعذر حذف تسجيل الدخول/u);
    assert.equal(context.docs.has('users/user-a/progress/state'), false);
    assert.equal(context.docs.has('usage/user-a'), false);
    assert.equal(context.deletedUser, null);
    const writesBefore = context.transactionWrites.length;
    await context.service.syncNow();
    assert.equal(context.transactionWrites.length, writesBefore);
  });
});

test('pending deletion marker survives service restart and blocks progress sync', async () => {
  await withOffline(async () => {
    const first = await makeService({deleteError: Object.assign(new Error('auth unavailable'), {code: 'auth/requires-recent-login'})});
    await assert.rejects(first.service.deleteAccount(), /حُذفت بيانات الحساب السحابية، لكن تعذر حذف تسجيل الدخول/u);
    const restarted = await makeService();
    await restarted.service.syncNow();
    assert.equal(restarted.transactionWrites.length, 0);
    assert.match(restarted.latestStatus.message, /طلب حذف غير مكتمل/u);
  });
});

test('local storage removal failure is reported after Auth and cloud deletion without deleting guest state', async () => {
  await withOffline(async () => {
    const context = await makeService({localDeleteResult: false});
    await context.service.deleteAccount();
    assert.equal(context.docs.has('users/user-a/progress/state'), false);
    assert.equal(context.deletedUser, context.user);
    assert.match(context.latestStatus.message, /تعذر إزالة نسخة التقدم المحلية/u);
  });
});
