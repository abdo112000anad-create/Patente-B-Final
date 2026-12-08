'use strict';

const {onCall, HttpsError} = require('firebase-functions/v2/https');
const {onUserDeleted} = require('firebase-functions/v2/identity');
const {getApps, initializeApp} = require('firebase-admin/app');
const {getFirestore, FieldValue} = require('firebase-admin/firestore');
const {createUsageOperations} = require('./usage-operations');

const REGION = 'europe-west1';
if (!getApps().length) initializeApp();
const db = getFirestore();
const operations = createUsageOperations({db, serverTimestamp: () => FieldValue.serverTimestamp()});

function requireAuth(request) {
  if (!request.auth?.uid) throw new HttpsError('unauthenticated', 'Authentication is required.');
  return request.auth.uid;
}

function translateError(error) {
  const allowed = new Set([
    'invalid-argument', 'unauthenticated', 'failed-precondition', 'permission-denied',
    'resource-exhausted', 'not-found', 'already-exists', 'aborted', 'deadline-exceeded', 'unavailable'
  ]);
  if (error instanceof HttpsError) return error;
  if (allowed.has(error?.code)) return new HttpsError(error.code, error.message || 'Request failed.');
  return new HttpsError('internal', 'The requested account operation could not be completed.');
}

exports.getAiQuota = onCall({region: REGION, timeoutSeconds: 30, memory: '256MiB'}, async request => {
  const uid = requireAuth(request);
  try {
    const data = request.data || {};
    return await operations.getAiQuota({uid, type: data.type ?? null, consume: data.consume ?? false});
  } catch (error) {
    throw translateError(error);
  }
});

exports.removeMyUsageContributions = onCall({region: REGION, timeoutSeconds: 540, memory: '512MiB'}, async request => {
  const uid = requireAuth(request);
  const authTime = Number(request.auth.token?.auth_time);
  const ageSeconds = Date.now() / 1000 - authTime;
  if (!Number.isFinite(authTime) || ageSeconds < 0 || ageSeconds > 300) {
    throw new HttpsError('failed-precondition', 'A recent sign-in is required to delete the account.');
  }
  try {
    return await operations.removeMyUsageContributions({uid});
  } catch (error) {
    throw translateError(error);
  }
});

// Remove the UID-only deletion guard once Firebase Auth confirms the user is gone.
exports.cleanupDeletedAccountTombstone = onUserDeleted({region: REGION}, async event => {
  const uid = event.data?.uid;
  if (!uid) return;
  await db.collection('account_deletions').doc(uid).delete().catch(error => {
    if (error?.code !== 5 && error?.code !== 'not-found') throw error;
  });
});
