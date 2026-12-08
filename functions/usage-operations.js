'use strict';

const DAILY_MEDIA_LIMIT = 1500;
const MAX_DELETE_DAYS_PER_TRANSACTION = 200;
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/u;

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validDay(value) {
  if (typeof value !== 'string' || !DAY_KEY.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function count(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.floor(number)) : 0;
}

function operationError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function createUsageOperations({db, serverTimestamp = () => new Date()} = {}) {
  if (!db || typeof db.collection !== 'function' || typeof db.runTransaction !== 'function') {
    throw new TypeError('A Firestore Admin database is required');
  }

  function refs(uid) {
    return {
      user: db.collection('usage').doc(uid),
      deletion: db.collection('account_deletions').doc(uid),
      progress: db.collection('users').doc(uid).collection('progress').doc('state')
    };
  }

  async function getAiQuota({uid, type = null, consume = false} = {}) {
    if (typeof uid !== 'string' || !uid.trim() || uid.length > 128) {
      throw operationError('invalid-argument', 'A valid authenticated UID is required.');
    }
    if (type !== null && type !== undefined && !['text', 'media'].includes(type)) {
      throw operationError('invalid-argument', 'Unsupported quota type.');
    }
    if (typeof consume !== 'boolean' || (consume && type !== 'text' && type !== 'media')) {
      throw operationError('invalid-argument', 'A quota type is required when consuming usage.');
    }

    const today = new Date().toISOString().slice(0, 10);
    const {user: userRef, deletion: deletionRef} = refs(uid);
    const totalsRef = db.collection('usage_daily').doc(today);

    return db.runTransaction(async transaction => {
      const [deletionSnapshot, userSnapshot, totalsSnapshot] = await Promise.all([
        transaction.get(deletionRef), transaction.get(userRef), transaction.get(totalsRef)
      ]);
      const oldUser = userSnapshot.exists ? (userSnapshot.data() || {}) : {};
      if (deletionSnapshot.exists || oldUser.accountDeletionState === 'deleting') {
        throw operationError('failed-precondition', 'Account deletion is in progress.');
      }
      const oldTotals = totalsSnapshot.exists ? (totalsSnapshot.data() || {}) : {};
      const userIsActiveToday = userSnapshot.exists && oldUser.lastReset === today;
      const totalsAreCurrent = totalsSnapshot.exists && oldTotals.lastReset === today;
      let textCount = userIsActiveToday ? count(oldUser.textCount) : 0;
      let mediaCount = userIsActiveToday ? count(oldUser.mediaCount) : 0;
      const dailyContributions = isRecord(oldUser.dailyContributions) ? {...oldUser.dailyContributions} : {};
      const oldTodayContribution = dailyContributions[today];
      let contributedText = isRecord(oldTodayContribution) && oldTodayContribution.removed !== true
        ? count(oldTodayContribution.textCount)
        : userIsActiveToday ? textCount : 0;
      let contributedMedia = isRecord(oldTodayContribution) && oldTodayContribution.removed !== true
        ? count(oldTodayContribution.mediaCount)
        : userIsActiveToday ? mediaCount : 0;
      let totalTextCount = totalsAreCurrent ? count(oldTotals.textCount) : 0;
      let totalMediaCount = totalsAreCurrent ? count(oldTotals.mediaCount) : 0;
      let activeUserCount = totalsAreCurrent ? count(oldTotals.activeUserCount) : 0;
      if (!userIsActiveToday) activeUserCount += 1;
      activeUserCount = Math.max(1, activeUserCount);

      const allocationIsCurrent = userIsActiveToday && Number(oldUser.allocationActiveUsers) === activeUserCount;
      const available = Math.max(0, DAILY_MEDIA_LIMIT - totalMediaCount);
      const mediaQuota = allocationIsCurrent
        ? Math.max(mediaCount, count(oldUser.mediaQuota))
        : mediaCount + Math.floor(available / activeUserCount);
      const allowed = type !== 'media' || !consume || (mediaCount < mediaQuota && totalMediaCount < DAILY_MEDIA_LIMIT);
      if (consume && allowed) {
        if (type === 'text') {
          textCount += 1;
          contributedText += 1;
          totalTextCount += 1;
        } else {
          mediaCount += 1;
          contributedMedia += 1;
          totalMediaCount += 1;
        }
      }
      dailyContributions[today] = {textCount: contributedText, mediaCount: contributedMedia, active: true};
      transaction.set(userRef, {
        userId: uid,
        textCount,
        mediaCount,
        lastReset: today,
        textQuota: null,
        mediaQuota,
        allocationActiveUsers: activeUserCount,
        dailyContributions
      });
      transaction.set(totalsRef, {
        textCount: totalTextCount,
        mediaCount: totalMediaCount,
        activeUserCount,
        lastReset: today
      });
      return {
        allowed,
        userId: uid,
        textCount,
        mediaCount,
        textRemaining: null,
        mediaRemaining: Math.max(0, mediaQuota - mediaCount),
        textQuota: null,
        mediaQuota,
        activeUsers: activeUserCount,
        tracked: true
      };
    });
  }

  async function removeMyUsageContributions({uid} = {}) {
    if (typeof uid !== 'string' || !uid.trim() || uid.length > 128) {
      throw operationError('invalid-argument', 'A valid authenticated UID is required.');
    }
    const {user: userRef, deletion: deletionRef, progress: progressRef} = refs(uid);

    // This tombstone and the accountDeletionState check close the race with any
    // concurrent quota transaction before shared totals are touched.
    await db.runTransaction(async transaction => {
      const [deletionSnapshot, userSnapshot] = await Promise.all([
        transaction.get(deletionRef), transaction.get(userRef)
      ]);
      if (!deletionSnapshot.exists) {
        transaction.set(deletionRef, {state: 'deleting', startedAt: serverTimestamp()});
      }
      if (userSnapshot.exists) {
        transaction.set(userRef, {...(userSnapshot.data() || {}), accountDeletionState: 'deleting'});
      }
      transaction.delete(progressRef);
    });

    let processedDays = 0;
    while (true) {
      const processed = await db.runTransaction(async transaction => {
        const userSnapshot = await transaction.get(userRef);
        if (!userSnapshot.exists) return false;
        const quota = userSnapshot.data() || {};
        const ledger = isRecord(quota.dailyContributions) ? {...quota.dailyContributions} : {};
        // Safe migration for the legacy single-day counters: use the date
        // recorded on this UID's own quota document, not a client-supplied date.
        if (validDay(quota.lastReset) && !Object.prototype.hasOwnProperty.call(ledger, quota.lastReset)) {
          ledger[quota.lastReset] = {
            textCount: count(quota.textCount),
            mediaCount: count(quota.mediaCount),
            active: true
          };
        }
        const entries = Object.entries(ledger)
          .filter(([day, value]) => validDay(day) && isRecord(value) && value.removed !== true)
          .slice(0, MAX_DELETE_DAYS_PER_TRANSACTION);
        if (!entries.length) {
          transaction.delete(userRef);
          return false;
        }

        const totalRefs = entries.map(([day]) => db.collection('usage_daily').doc(day));
        const totalSnapshots = await Promise.all(totalRefs.map(ref => transaction.get(ref)));
        const nextLedger = {...ledger};
        for (let index = 0; index < entries.length; index += 1) {
          const [day, contribution] = entries[index];
          nextLedger[day] = {...contribution, removed: true};
          const snapshot = totalSnapshots[index];
          if (!snapshot.exists) continue;
          const totals = snapshot.data() || {};
          // Never subtract from a reused/stale document for a different day.
          if (totals.lastReset !== day) continue;
          transaction.set(totalRefs[index], {
            ...totals,
            textCount: Math.max(0, count(totals.textCount) - count(contribution.textCount)),
            mediaCount: Math.max(0, count(totals.mediaCount) - count(contribution.mediaCount)),
            activeUserCount: Math.max(0, count(totals.activeUserCount) - (contribution.active === true ? 1 : 0))
          });
        }
        transaction.set(userRef, {...quota, accountDeletionState: 'deleting', dailyContributions: nextLedger});
        return true;
      });
      if (!processed) break;
      processedDays += 1;
    }

    return {processedDays, sharedDocumentsDeleted: false};
  }

  return {getAiQuota, removeMyUsageContributions};
}

module.exports = {createUsageOperations, DAILY_MEDIA_LIMIT, MAX_DELETE_DAYS_PER_TRANSACTION};
