'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const PROGRESS_PATH = 'users/user-a/progress/state';
const OTHER_PROGRESS_PATH = 'users/user-b/progress/state';
const SHARED_TODAY_PATH = 'usage_daily/2026-12-08';
const OWN_USAGE_PATH = 'usage/user-a';
const OTHER_USAGE_PATH = 'usage/user-b';
const sharedUsage = {textCount: 12, mediaCount: 7, activeUserCount: 4, lastReset: '2026-12-08', untouched: 'keep'};

async function makeService({cloudDeleteError = null, cloudDeleteErrorPath = null, deleteError = null, authTime = null, holdRead = false, holdWrite = false, localDeleteResult = true, seedProgress = true, seedUsage = true} = {}) {
  const user = {uid: 'user-a', email: 'a@example.test', emailVerified: true};
  const auth = {currentUser: user};
  let authListener;
  let deletedUser = null;
  const deletedPaths = [];
  const events = [];
  const syncWrites = [];
  const syncValues = [];
  const docs = new Map([
    ...(seedProgress ? [[PROGRESS_PATH, {payload: {completedLessons: ['u1-l1']}}]] : []),
    [OTHER_PROGRESS_PATH, {payload: {completedLessons: ['u2-l3']}}],
    [SHARED_TODAY_PATH, structuredClone(sharedUsage)],
    ...(seedUsage ? [[OWN_USAGE_PATH, {userId: 'user-a', textCount: 2, mediaCount: 1, lastReset: '2026-12-08'}]] : []),
    [OTHER_USAGE_PATH, {userId: 'user-b', textCount: 5, mediaCount: 3, lastReset: '2026-12-08'}]
  ]);
  let readStartedResolve;
  let writeStartedResolve;
  let releaseRead = () => {};
  let releaseWrite = () => {};
  const readStarted = new Promise(resolve => { readStartedResolve = resolve; });
  const writeStarted = new Promise(resolve => { writeStartedResolve = resolve; });
  const readGate = holdRead ? new Promise(resolve => { releaseRead = resolve; }) : Promise.resolve();
  const writeGate = holdWrite ? new Promise(resolve => { releaseWrite = resolve; }) : Promise.resolve();
  const clone = value => value === undefined ? undefined : structuredClone(value);
  const sdk = {
    onAuthStateChanged: (_auth, listener) => { authListener = listener; listener(auth.currentUser); },
    reload: async target => target,
    getIdToken: async () => 'test-token',
    getIdTokenResult: async () => ({authTime: authTime || new Date().toISOString()}),
    serverTimestamp: () => 'server-time',
    doc: (_db, ...parts) => ({path: parts.join('/') }),
    getDoc: async ref => {
      events.push(`get-doc:${ref.path}`); readStartedResolve(); await readGate;
      const value = docs.get(ref.path);
      return {exists: () => value !== undefined, data: () => clone(value)};
    },
    setDoc: async (ref, value) => {
      events.push(`set-doc:${ref.path}`); syncWrites.push(ref.path); syncValues.push(clone(value)); writeStartedResolve(); await writeGate;
      docs.set(ref.path, clone(value)); events.push('write-complete');
    },
    deleteDoc: async ref => {
      events.push(`delete-doc:${ref.path}`);
      if (cloudDeleteError && (!cloudDeleteErrorPath || cloudDeleteErrorPath === ref.path)) throw cloudDeleteError;
      deletedPaths.push(ref.path);
      docs.delete(ref.path);
    },
    deleteUser: async target => {
      events.push('delete-user');
      if (deleteError) throw deleteError;
      deletedUser = target;
      auth.currentUser = null;
      authListener?.(null);
    }
  };
  const {createAccountService} = await import('../src/firebase-account.mjs');
  const service = createAccountService({
    firebaseConfig: {}, getState: () => ({}), replaceState: () => {}, getContext: () => ({}),
    onAccountDeleted: () => localDeleteResult,
    deps: {auth, db: {}, sdk}
  });
  let latestStatus = null;
  service.subscribe(status => { latestStatus = status; });
  return {
    service, user, docs, events, syncWrites, syncValues, deletedPaths,
    readStarted, writeStarted, releaseRead, releaseWrite,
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

test('deletion removes only the signed-in UID progress and usage docs before Firebase Auth', async () => {
  await withOffline(async () => {
    const context = await makeService();
    await context.service.deleteAccount();
    assert.equal(context.docs.has(PROGRESS_PATH), false);
    assert.equal(context.docs.has(OWN_USAGE_PATH), false);
    assert.equal(context.docs.has(OTHER_PROGRESS_PATH), true);
    assert.equal(context.docs.has(OTHER_USAGE_PATH), true);
    assert.deepEqual(context.docs.get(SHARED_TODAY_PATH), sharedUsage);
    assert.deepEqual(context.deletedPaths, [PROGRESS_PATH, OWN_USAGE_PATH]);
    assert.ok(context.events.indexOf(`delete-doc:${PROGRESS_PATH}`) < context.events.indexOf(`delete-doc:${OWN_USAGE_PATH}`));
    assert.ok(context.events.indexOf(`delete-doc:${OWN_USAGE_PATH}`) < context.events.indexOf('delete-user'));
    assert.equal(context.deletedUser, context.user);
  });
});

test('a Firestore permission failure preserves the Auth account and blocks further sync', async () => {
  await withOffline(async () => {
    const context = await makeService({cloudDeleteError: Object.assign(new Error('permission denied'), {code: 'permission-denied'})});
    await assert.rejects(context.service.deleteAccount(), /تعذر إكمال حذف الحساب/u);
    assert.equal(context.docs.has(PROGRESS_PATH), true);
    assert.equal(context.docs.has(OWN_USAGE_PATH), true);
    assert.deepEqual(context.deletedPaths, []);
    assert.equal(context.deletedUser, null);
    assert.equal(context.events.includes('delete-user'), false);
    const writesBefore = context.syncWrites.length;
    await context.service.syncNow();
    assert.equal(context.syncWrites.length, writesBefore);
  });
});

test('a permission failure on the owner usage doc leaves a safe retry state after progress deletion', async () => {
  await withOffline(async () => {
    const context = await makeService({
      cloudDeleteErrorPath: OWN_USAGE_PATH,
      cloudDeleteError: Object.assign(new Error('permission denied'), {code: 'permission-denied'})
    });
    await assert.rejects(context.service.deleteAccount(), /تعذر إكمال حذف الحساب/u);
    assert.equal(context.docs.has(PROGRESS_PATH), false);
    assert.equal(context.docs.has(OWN_USAGE_PATH), true);
    assert.equal(context.docs.has(OTHER_USAGE_PATH), true);
    assert.deepEqual(context.docs.get(SHARED_TODAY_PATH), sharedUsage);
    assert.deepEqual(context.deletedPaths, [PROGRESS_PATH]);
    assert.equal(context.deletedUser, null);
    assert.equal(context.events.includes('delete-user'), false);
    const writesBefore = context.syncWrites.length;
    await context.service.syncNow();
    assert.equal(context.syncWrites.length, writesBefore);
  });
});

test('a connectivity failure on the owner usage doc preserves Auth and shared records', async () => {
  await withOffline(async () => {
    const context = await makeService({
      cloudDeleteErrorPath: OWN_USAGE_PATH,
      cloudDeleteError: Object.assign(new Error('network unavailable'), {code: 'unavailable'})
    });
    await assert.rejects(context.service.deleteAccount(), /تعذر إكمال حذف الحساب/u);
    assert.equal(context.docs.has(PROGRESS_PATH), false);
    assert.equal(context.docs.has(OWN_USAGE_PATH), true);
    assert.equal(context.docs.has(OTHER_USAGE_PATH), true);
    assert.deepEqual(context.docs.get(SHARED_TODAY_PATH), sharedUsage);
    assert.equal(context.deletedUser, null);
    assert.equal(context.events.includes('delete-user'), false);
  });
});

test('the persistent local deletion guard must be writable before cloud deletion', async () => {
  await withEnvironment(false, async () => {
    const context = await makeService();
    await assert.rejects(context.service.deleteAccount(), /تعذر حذف الحساب|تعذر إكمال حذف الحساب/u);
    assert.equal(context.docs.has(PROGRESS_PATH), true);
    assert.equal(context.docs.has(OWN_USAGE_PATH), true);
    assert.equal(context.deletedUser, null);
    assert.equal(context.events.some(event => event.startsWith('delete-doc:')), false);
  }, {storageThrows: true});
});

test('deletion prevents a pending read from starting a write', {timeout: 5000}, async () => {
  await withOnline(async () => {
    const context = await makeService({holdRead: true});
    await context.readStarted;
    const deletion = context.service.deleteAccount();
    await nextTurn();
    context.releaseRead();
    await deletion;
    assert.equal(context.syncWrites.length, 0);
    assert.ok(context.events.indexOf(`get-doc:${PROGRESS_PATH}`) < context.events.indexOf(`delete-doc:${PROGRESS_PATH}`));
    assert.ok(context.events.indexOf(`delete-doc:${PROGRESS_PATH}`) < context.events.indexOf(`delete-doc:${OWN_USAGE_PATH}`));
  });
});

test('deletion waits for a progress write already submitted before removing its documents', {timeout: 5000}, async () => {
  await withOnline(async () => {
    const context = await makeService({holdWrite: true, seedProgress: false});
    const started = await Promise.race([context.writeStarted.then(() => true), new Promise(resolve => setTimeout(() => resolve(false), 500))]);
    assert.equal(started, true, `sync never reached write: ${JSON.stringify(context.events)}`);
    const deletion = context.service.deleteAccount();
    await nextTurn();
    context.releaseWrite();
    await deletion;
    const syncWrite = context.events.indexOf(`set-doc:${PROGRESS_PATH}`);
    const cleanupWrite = context.events.indexOf(`delete-doc:${PROGRESS_PATH}`);
    assert.ok(context.events.indexOf(`get-doc:${PROGRESS_PATH}`) < syncWrite);
    assert.ok(syncWrite >= 0 && cleanupWrite > syncWrite);
    assert.ok(context.events.indexOf('write-complete') < context.events.lastIndexOf('delete-user'));
    assert.equal(context.docs.has(PROGRESS_PATH), false);
    assert.equal(context.docs.has(OWN_USAGE_PATH), false);
    const payload = JSON.parse(context.syncValues[0].payload);
    assert.equal(payload.format, 'patente-b-cloud-progress');
    assert.ok(payload.progress);
  });
});

test('stale authentication refuses deletion before setting the guard or touching data', async () => {
  await withOffline(async () => {
    const context = await makeService({authTime: new Date(Date.now() - 6 * 60_000).toISOString()});
    await assert.rejects(context.service.deleteAccount(), /سجّل الدخول مجددًا/u);
    assert.equal(context.events.some(event => event.startsWith('delete-doc:')), false);
    assert.equal(context.deletedUser, null);
    assert.equal(context.docs.has(PROGRESS_PATH), true);
    assert.equal(context.docs.has(OWN_USAGE_PATH), true);
  });
});

test('failed Firebase Auth deletion preserves local state and blocks sync after cloud data removal', async () => {
  await withOffline(async () => {
    const context = await makeService({deleteError: Object.assign(new Error('recent login required'), {code: 'auth/requires-recent-login'})});
    await assert.rejects(context.service.deleteAccount(), /حُذفت بيانات الحساب السحابية، لكن تعذر حذف تسجيل الدخول/u);
    assert.equal(context.docs.has(PROGRESS_PATH), false);
    assert.equal(context.docs.has(OWN_USAGE_PATH), false);
    assert.equal(context.docs.has(OTHER_PROGRESS_PATH), true);
    assert.equal(context.docs.has(OTHER_USAGE_PATH), true);
    assert.deepEqual(context.docs.get(SHARED_TODAY_PATH), sharedUsage);
    assert.equal(context.deletedUser, null);
    const writesBefore = context.syncWrites.length;
    await context.service.syncNow();
    assert.equal(context.syncWrites.length, writesBefore);
  });
});

test('a pending deletion marker survives restart and prevents progress synchronization', async () => {
  await withOffline(async () => {
    const first = await makeService({deleteError: Object.assign(new Error('auth unavailable'), {code: 'auth/requires-recent-login'})});
    await assert.rejects(first.service.deleteAccount(), /حُذفت بيانات الحساب السحابية، لكن تعذر حذف تسجيل الدخول/u);
    const restarted = await makeService();
    await restarted.service.syncNow();
    assert.equal(restarted.syncWrites.length, 0);
    assert.match(restarted.latestStatus.message, /طلب حذف غير مكتمل/u);
  });
});

test('missing progress and usage docs are idempotently deleted before account removal', async () => {
  await withOffline(async () => {
    const context = await makeService({seedProgress: false, seedUsage: false});
    await context.service.deleteAccount();
    assert.deepEqual(context.deletedPaths, [PROGRESS_PATH, OWN_USAGE_PATH]);
    assert.equal(context.deletedUser, context.user);
    assert.equal(context.docs.has(OTHER_USAGE_PATH), true);
    assert.deepEqual(context.docs.get(SHARED_TODAY_PATH), sharedUsage);
  });
});

test('local progress cleanup failure is reported after cloud and Auth deletion', async () => {
  await withOffline(async () => {
    const context = await makeService({localDeleteResult: false});
    await context.service.deleteAccount();
    assert.equal(context.docs.has(PROGRESS_PATH), false);
    assert.equal(context.docs.has(OWN_USAGE_PATH), false);
    assert.equal(context.docs.has(OTHER_USAGE_PATH), true);
    assert.deepEqual(context.docs.get(SHARED_TODAY_PATH), sharedUsage);
    assert.equal(context.deletedUser, context.user);
    assert.match(context.latestStatus.message, /تعذر إزالة نسخة التقدم المحلية/u);
  });
});
