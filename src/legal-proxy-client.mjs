export const MAX_QUESTION_LENGTH = 200;
export const FAILURE_MESSAGE = 'تعذر الحصول على إجابة آمنة حاليًا. تحقق من الاتصال وإعداد الخدمة ثم أعد المحاولة.';
export const INVALID_QUESTION_MESSAGE = 'اكتب سؤالًا صالحًا لا يتجاوز 200 حرف.';
export const AUTH_REQUIRED_MESSAGE = 'يلزم تسجيل الدخول من صفحة الملف الشخصي لاستخدام المساعد الآمن.';
export const ANDROID_ONLY_MESSAGE = 'المساعد الآمن متاح عبر تطبيق Android المعتمد فقط.';
export const PINNED_PROXY_HOST = 'patente-b-legal-assistant-proxy.abdo112000anad.workers.dev';

function validEndpoint(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.hostname.toLowerCase() !== PINNED_PROXY_HOST
      || (url.port && url.port !== '443') || url.pathname !== '/ask'
      || url.username || url.password || url.search || url.hash) return null;
    return url.href;
  } catch {
    return null;
  }
}

function validToken(value) {
  if (typeof value !== 'string') return null;
  const token = value.trim();
  if (token.length > 8192 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return null;
  return token;
}

function resolve(value) {
  try { return typeof value === 'function' ? value() : value; }
  catch { return null; }
}

function isAndroidNativeDefault() {
  try {
    return globalThis.Capacitor?.isNativePlatform?.() === true
      && globalThis.Capacitor?.getPlatform?.() === 'android';
  } catch { return false; }
}

export function createLegalProxyClient({endpoint, appCheckPlugin, getIdToken, proxyPlugin, isAndroidNative = isAndroidNativeDefault} = {}) {
  const getEndpoint = () => validEndpoint(resolve(endpoint));
  const getAppCheckPlugin = () => resolve(appCheckPlugin);
  const getProxyPlugin = () => resolve(proxyPlugin);

  async function askLegalProxy(userQuestion) {
    if (typeof userQuestion !== 'string') return INVALID_QUESTION_MESSAGE;
    const question = userQuestion.trim();
    if (!question || [...question].length > MAX_QUESTION_LENGTH) return INVALID_QUESTION_MESSAGE;
    const safeEndpoint = getEndpoint();
    if (!safeEndpoint) return FAILURE_MESSAGE;
    if (typeof isAndroidNative !== 'function' || !isAndroidNative()) return ANDROID_ONLY_MESSAGE;

    try {
      const nativeProxy = getProxyPlugin();
      if (!nativeProxy || typeof nativeProxy.ask !== 'function' || typeof getIdToken !== 'function') return FAILURE_MESSAGE;
      const firebaseIdToken = validToken(await getIdToken());
      if (!firebaseIdToken) return AUTH_REQUIRED_MESSAGE;

      const appCheck = getAppCheckPlugin();
      if (!appCheck || typeof appCheck.getToken !== 'function') return FAILURE_MESSAGE;
      const appCheckResult = await appCheck.getToken();
      const appCheckToken = validToken(appCheckResult?.token);
      if (!appCheckToken) return FAILURE_MESSAGE;

      const result = await nativeProxy.ask({
        endpoint: safeEndpoint,
        question,
        firebaseIdToken,
        appCheckToken
      });
      if (!result || typeof result.answer !== 'string' || !result.answer.trim()) return FAILURE_MESSAGE;
      return result.answer.trim();
    } catch {
      // Do not log or expose tokens, pinning failures, network errors, or response details.
      return FAILURE_MESSAGE;
    }
  }

  return {askLegalProxy, isConfigured: () => !!getEndpoint() && !!getProxyPlugin() && !!getAppCheckPlugin()};
}
