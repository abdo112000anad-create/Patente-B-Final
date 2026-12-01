'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

test('profile exposes opt-in local reminder controls, time, and privacy explanation', () => {
  const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8');
  const reminders = fs.readFileSync(path.join(root, 'src/lesson-reminders.mjs'), 'utf8');
  assert.match(app, /id="lessonReminderForm"/u);
  assert.match(app, /id="lessonReminderEnabled" type="checkbox"/u);
  assert.match(app, /id="lessonReminderTime" type="time"/u);
  assert.match(app, /تذكيرات يومية اختيارية تُحفظ على هذا الجهاز فقط/u);
  assert.match(app, /ليست إشعارات دفع ولا تُرسل إلى خادم/u);
  assert.match(reminders, /localNotificationActionPerformed/u);
});

test('notification permission and scheduling stay opt-in, daily, and inexact', () => {
  const reminders = fs.readFileSync(path.join(root, 'src/lesson-reminders.mjs'), 'utf8');
  assert.match(reminders, /if \(!enabled\)/u);
  assert.match(reminders, /await localNotifications\.requestPermissions\(\)/u);
  assert.match(reminders, /schedule: \{on: \{hour: parsedTime\.hour, minute: parsedTime\.minute\}, repeats: true\}/u);
  assert.match(reminders, /isExactNotification: false/u);
  assert.match(reminders, /onOpenNextLesson\(\)/u);
  assert.doesNotMatch(reminders, /fetch\(|https?:\/\//u);

  const manifest = fs.readFileSync(path.join(root, 'android/app/src/main/AndroidManifest.xml'), 'utf8');
  assert.match(manifest, /android\.permission\.POST_NOTIFICATIONS/u);
  assert.match(manifest, /android\.permission\.SCHEDULE_EXACT_ALARM" tools:node="remove"/u);
});

test('the reminder feature does not add a push-notification SDK', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const dependencies = {...pkg.dependencies, ...pkg.devDependencies};
  assert.equal(Object.hasOwn(dependencies, '@capacitor/push-notifications'), false);
  assert.equal(Object.hasOwn(dependencies, 'firebase/messaging'), false);
});

test('a reminder tap received during boot is deferred until the app has rendered and is ready', () => {
  const app = fs.readFileSync(path.join(root, 'src/app.js'), 'utf8');
  assert.match(app, /createDeferredAction\(\{isReady:\(\)=>appReady,onAction:openNextAvailableLesson\}\)/u);
  assert.match(app, /onOpenNextLesson:openNextLessonFromReminder/u);
  const courseReady = app.indexOf('lessonModules=(course.modules||[])');
  const appReadyAssignment = app.indexOf('render(\'home\');appReady=true;');
  const flushPendingTap = app.indexOf('reminderOpenGate.flush()');
  assert.ok(courseReady >= 0);
  assert.ok(appReadyAssignment > courseReady);
  assert.ok(flushPendingTap > appReadyAssignment);
  assert.match(app, /if\(reminderOpenGate\.hasPending\)\{welcomeDialog\?\.close\(\);reminderOpenGate\.flush\(\);\}/u);
});
