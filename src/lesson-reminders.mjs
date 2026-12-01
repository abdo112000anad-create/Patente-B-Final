export const LESSON_REMINDER_STORAGE_KEY = 'patente-b-lesson-reminder-v1';
export const LESSON_REMINDER_CHANNEL_ID = 'patente-b-lesson-reminders';
export const LESSON_REMINDER_NOTIFICATION_IDS = Object.freeze([86001, 86002]);
const ACTION_TYPE = 'patente-b-lesson-reminder';
const DEFAULT_TIME = '19:00';

export function createDeferredAction({isReady = () => false, onAction = () => {}} = {}) {
  let pending = false;
  function run() {
    let ready = false;
    try { ready = isReady() === true; } catch {}
    if (!ready) { pending = true; return false; }
    try {
      const result = onAction();
      pending = false;
      return result ?? true;
    } catch (error) {
      pending = true;
      throw error;
    }
  }
  return {request: run, flush: () => pending ? run() : false, get hasPending() { return pending; }};
}

function validTime(value) {
  const match = /^(\d{2}):(\d{2})$/u.exec(String(value || ''));
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  return hour <= 23 && minute <= 59 ? {time: `${match[1]}:${match[2]}`, hour, minute} : null;
}

function readPreferences(storage) {
  try {
    const parsed = JSON.parse(storage?.getItem(LESSON_REMINDER_STORAGE_KEY) || 'null');
    const time = validTime(parsed?.time)?.time || DEFAULT_TIME;
    const notificationId = LESSON_REMINDER_NOTIFICATION_IDS.includes(Number(parsed?.notificationId))
      ? Number(parsed.notificationId)
      : LESSON_REMINDER_NOTIFICATION_IDS[0];
    return {enabled: parsed?.enabled === true, time, notificationId};
  } catch {
    return {enabled: false, time: DEFAULT_TIME, notificationId: LESSON_REMINDER_NOTIFICATION_IDS[0]};
  }
}

export function createLessonReminderService({
  localNotifications,
  storage = globalThis.localStorage,
  isNativeAndroid = () => globalThis.Capacitor?.isNativePlatform?.() === true && globalThis.Capacitor?.getPlatform?.() === 'android',
  onOpenNextLesson = () => {}
} = {}) {
  let preferences = readPreferences(storage);
  let listenerPromise = null;

  function publicPreferences() {
    return {enabled: preferences.enabled, time: preferences.time};
  }

  function save(next) {
    try {
      if (!storage || typeof storage.setItem !== 'function') return false;
      storage.setItem(LESSON_REMINDER_STORAGE_KEY, JSON.stringify(next));
      preferences = next;
      return true;
    } catch {
      return false;
    }
  }

  async function cancelPending(ids) {
    if (typeof localNotifications?.getPending !== 'function' || typeof localNotifications?.cancel !== 'function') {
      throw new Error('notification-cancel-unavailable');
    }
    const pending = await localNotifications.getPending();
    const idSet = new Set(ids);
    const notifications = (pending?.notifications || [])
      .filter(item => idSet.has(Number(item.id)))
      .map(item => ({id: Number(item.id)}));
    if (notifications.length) await localNotifications.cancel({notifications});
  }

  async function initialize() {
    if (!isNativeAndroid() || typeof localNotifications?.addListener !== 'function') {
      return {ok: false, reason: 'unsupported', preferences: publicPreferences()};
    }
    if (!listenerPromise) {
      listenerPromise = Promise.resolve(localNotifications.addListener('localNotificationActionPerformed', action => {
        if (action?.actionId !== 'tap' || action?.notification?.extra?.type !== ACTION_TYPE) return;
        try {
          const result = onOpenNextLesson();
          result?.catch?.(() => {});
        } catch {}
      })).catch(() => {
        listenerPromise = null;
      });
    }
    await listenerPromise;
    return {ok: true, preferences: publicPreferences()};
  }

  async function setEnabled(enabled, time = preferences.time) {
    const parsedTime = validTime(time);
    if (!parsedTime) return {ok: false, reason: 'invalid-time', preferences: publicPreferences()};
    if (!isNativeAndroid() || !localNotifications) return {ok: false, reason: 'unsupported', preferences: publicPreferences()};

    if (!enabled) {
      try {
        await cancelPending(LESSON_REMINDER_NOTIFICATION_IDS);
      } catch {
        return {ok: false, reason: 'cancel-failed', preferences: publicPreferences()};
      }
      const next = {...preferences, enabled: false, time: parsedTime.time};
      if (!save(next)) return {ok: false, reason: 'storage-unavailable', preferences: publicPreferences()};
      return {ok: true, preferences: publicPreferences()};
    }

    try {
      const status = await localNotifications.checkPermissions();
      const permission = status?.display === 'granted' ? status : await localNotifications.requestPermissions();
      if (permission?.display !== 'granted') return {ok: false, reason: 'permission-denied', preferences: publicPreferences()};
      await localNotifications.createChannel({
        id: LESSON_REMINDER_CHANNEL_ID,
        name: 'تذكيرات الدروس',
        description: 'تذكير محلي اختياري لمتابعة دروس Patente B بالعربي'
      });

      const oldId = preferences.enabled ? preferences.notificationId : null;
      const newId = oldId === LESSON_REMINDER_NOTIFICATION_IDS[0]
        ? LESSON_REMINDER_NOTIFICATION_IDS[1]
        : LESSON_REMINDER_NOTIFICATION_IDS[0];
      await cancelPending(oldId === null ? LESSON_REMINDER_NOTIFICATION_IDS : [newId]);
      await localNotifications.schedule({notifications: [{
        id: newId,
        title: 'حان وقت متابعة الدرس',
        body: 'افتح Patente B بالعربي وأكمل الدرس التالي عندما يناسبك.',
        schedule: {on: {hour: parsedTime.hour, minute: parsedTime.minute}, repeats: true},
        isExactNotification: false,
        channelId: LESSON_REMINDER_CHANNEL_ID,
        autoCancel: true,
        extra: {type: ACTION_TYPE}
      }]});
      if (oldId !== null) {
        try {
          await cancelPending([oldId]);
        } catch {
          await cancelPending([newId]).catch(() => {});
          return {ok: false, reason: 'replace-failed', preferences: publicPreferences()};
        }
      }

      const next = {enabled: true, time: parsedTime.time, notificationId: newId};
      if (!save(next)) {
        await cancelPending([newId]).catch(() => {});
        return {ok: false, reason: 'storage-unavailable', preferences: publicPreferences()};
      }
      return {ok: true, preferences: publicPreferences()};
    } catch {
      return {ok: false, reason: 'notification-unavailable', preferences: publicPreferences()};
    }
  }

  return {initialize, setEnabled, getPreferences: publicPreferences};
}
