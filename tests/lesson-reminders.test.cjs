'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

function fakeStorage() {
  const values = new Map();
  return {
    values,
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); }
  };
}

function fakeNotifications({permission = 'prompt', afterRequest = 'granted'} = {}) {
  const pending = new Map();
  const listeners = new Map();
  const calls = {requested: 0, channels: [], schedules: [], cancelled: []};
  let display = permission;
  return {
    pending, listeners, calls,
    async checkPermissions() { return {display}; },
    async requestPermissions() { calls.requested++; display = afterRequest; return {display}; },
    async createChannel(channel) { calls.channels.push(channel); },
    async getPending() { return {notifications: [...pending.values()]}; },
    async schedule({notifications}) {
      calls.schedules.push(notifications.map(item => ({...item, schedule: {...item.schedule, on: {...item.schedule.on}}})));
      for (const notification of notifications) pending.set(notification.id, notification);
    },
    async cancel({notifications}) {
      for (const notification of notifications) {
        calls.cancelled.push(notification.id);
        pending.delete(notification.id);
      }
    },
    async addListener(event, callback) { listeners.set(event, callback); return {remove() { listeners.delete(event); }}; }
  };
}

async function loadService() {
  return import('../src/lesson-reminders.mjs');
}

test('reminder is off by default and only schedules a daily inexact notification after explicit opt-in', async () => {
  const {createLessonReminderService, LESSON_REMINDER_STORAGE_KEY, LESSON_REMINDER_CHANNEL_ID} = await loadService();
  const storage = fakeStorage();
  const notifications = fakeNotifications();
  const service = createLessonReminderService({localNotifications: notifications, storage, isNativeAndroid: () => true});
  assert.deepEqual(service.getPreferences(), {enabled: false, time: '19:00'});
  assert.equal(notifications.calls.requested, 0);

  const initialized = await service.initialize();
  assert.equal(initialized.ok, true);
  assert.equal(notifications.calls.requested, 0);
  const result = await service.setEnabled(true, '08:35');
  assert.equal(result.ok, true);
  assert.deepEqual(service.getPreferences(), {enabled: true, time: '08:35'});
  assert.equal(notifications.calls.requested, 1);
  assert.equal(notifications.calls.channels[0].id, LESSON_REMINDER_CHANNEL_ID);
  assert.equal(notifications.pending.size, 1);
  const scheduled = [...notifications.pending.values()][0];
  assert.deepEqual(scheduled.schedule, {on: {hour: 8, minute: 35}, repeats: true});
  assert.equal(scheduled.isExactNotification, false);
  assert.equal(scheduled.extra.type, 'patente-b-lesson-reminder');
  assert.equal(storage.getItem(LESSON_REMINDER_STORAGE_KEY).includes('08:35'), true);
});

test('changing the reminder time replaces the prior schedule without duplicates', async () => {
  const {createLessonReminderService} = await loadService();
  const notifications = fakeNotifications({permission: 'granted'});
  const service = createLessonReminderService({localNotifications: notifications, storage: fakeStorage(), isNativeAndroid: () => true});
  assert.equal((await service.setEnabled(true, '07:10')).ok, true);
  assert.equal((await service.setEnabled(true, '09:20')).ok, true);
  assert.deepEqual(service.getPreferences(), {enabled: true, time: '09:20'});
  assert.equal(notifications.pending.size, 1);
  assert.deepEqual([...notifications.pending.values()][0].schedule.on, {hour: 9, minute: 20});
  assert.equal(notifications.calls.requested, 0);
});

test('turning reminders off cancels the scheduled notification and stores the disabled choice', async () => {
  const {createLessonReminderService} = await loadService();
  const notifications = fakeNotifications({permission: 'granted'});
  const service = createLessonReminderService({localNotifications: notifications, storage: fakeStorage(), isNativeAndroid: () => true});
  await service.setEnabled(true, '18:00');
  const result = await service.setEnabled(false, '18:00');
  assert.equal(result.ok, true);
  assert.deepEqual(service.getPreferences(), {enabled: false, time: '18:00'});
  assert.equal(notifications.pending.size, 0);
  assert.ok(notifications.calls.cancelled.length > 0);
});

test('denied notification permission does not schedule or enable the reminder', async () => {
  const {createLessonReminderService} = await loadService();
  const notifications = fakeNotifications({permission: 'prompt', afterRequest: 'denied'});
  const service = createLessonReminderService({localNotifications: notifications, storage: fakeStorage(), isNativeAndroid: () => true});
  const result = await service.setEnabled(true, '20:15');
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'permission-denied');
  assert.equal(service.getPreferences().enabled, false);
  assert.equal(notifications.calls.schedules.length, 0);
});

test('notification tap opens the next lesson only for this reminder action', async () => {
  const {createLessonReminderService} = await loadService();
  const notifications = fakeNotifications();
  let opens = 0;
  const service = createLessonReminderService({localNotifications: notifications, storage: fakeStorage(), isNativeAndroid: () => true, onOpenNextLesson: () => { opens++; }});
  await service.initialize();
  const listener = notifications.listeners.get('localNotificationActionPerformed');
  listener({actionId: 'tap', notification: {extra: {type: 'patente-b-lesson-reminder'}}});
  listener({actionId: 'dismiss', notification: {extra: {type: 'patente-b-lesson-reminder'}}});
  listener({actionId: 'tap', notification: {extra: {type: 'other'}}});
  assert.equal(opens, 1);
});

test('invalid time and non-Android environments neither request permission nor schedule', async () => {
  const {createLessonReminderService} = await loadService();
  const notifications = fakeNotifications();
  const service = createLessonReminderService({localNotifications: notifications, storage: fakeStorage(), isNativeAndroid: () => false});
  const badTime = await service.setEnabled(true, '25:61');
  const unsupported = await service.setEnabled(true, '09:00');
  assert.equal(badTime.reason, 'invalid-time');
  assert.equal(unsupported.reason, 'unsupported');
  assert.equal(notifications.calls.requested, 0);
  assert.equal(notifications.calls.schedules.length, 0);
});

test('early reminder taps queue until course data is ready and flush exactly once', async () => {
  const {createDeferredAction} = await loadService();
  let ready = false;
  let opens = 0;
  const action = createDeferredAction({isReady: () => ready, onAction: () => { opens++; }});
  assert.equal(action.request(), false);
  assert.equal(action.hasPending, true);
  assert.equal(action.flush(), false);
  assert.equal(opens, 0);
  ready = true;
  assert.equal(action.flush(), true);
  assert.equal(action.hasPending, false);
  assert.equal(action.flush(), false);
  assert.equal(opens, 1);
  assert.equal(action.request(), true);
  assert.equal(opens, 2);
});
