const MAX_QUESTION_LENGTH = 200;
const FAILURE_MESSAGE = 'تعذر الحصول على إجابة آمنة حاليًا. تحقق من الاتصال وإعداد الخدمة ثم أعد المحاولة.';
const INVALID_QUESTION_MESSAGE = 'اكتب سؤالًا صالحًا لا يتجاوز 200 حرف.';

function validEndpoint(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.hash) return null;
    return url.href;
  } catch {
    return null;
  }
}

function validToken(value) {
  if (typeof value !== 'string') return null;
  const token = value.trim();
  // Firebase App Check tokens are compact JWTs; reject empty or malformed plugin results.
  if (token.length > 8192 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return null;
  return token;
}

function nativeAppCheckPlugin() {
  return globalThis.Capacitor?.Plugins?.FirebaseAppCheck ?? null;
}

export function createLegalProxyClient({ endpoint, appCheckPlugin, fetchImpl } = {}) {
  const safeEndpoint = validEndpoint(endpoint);
  const getFetch = () => fetchImpl ?? globalThis.fetch;
  const getPlugin = () => appCheckPlugin ?? nativeAppCheckPlugin();

  async function askLegalProxy(userQuestion) {
    if (typeof userQuestion !== 'string') return INVALID_QUESTION_MESSAGE;
    const question = userQuestion.trim();
    if (!question || question.length > MAX_QUESTION_LENGTH) return INVALID_QUESTION_MESSAGE;
    if (!safeEndpoint) return FAILURE_MESSAGE;

    try {
      const plugin = getPlugin();
      if (!plugin || typeof plugin.getToken !== 'function') return FAILURE_MESSAGE;
      const result = await plugin.getToken();
      const token = validToken(result?.token);
      if (!token) return FAILURE_MESSAGE;

      const requestFetch = getFetch();
      if (typeof requestFetch !== 'function') return FAILURE_MESSAGE;
      const response = await requestFetch(safeEndpoint, {
        method: 'POST',
        redirect: 'error',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Firebase-AppCheck': token
        },
        body: JSON.stringify({question})
      });
      if (!response?.ok) return FAILURE_MESSAGE;
      const payload = await response.json();
      if (!payload || typeof payload.answer !== 'string' || !payload.answer.trim()) return FAILURE_MESSAGE;
      return payload.answer.trim();
    } catch {
      // Do not log plugin, token, network, or response errors; fail closed without fallback.
      return FAILURE_MESSAGE;
    }
  }

  return {askLegalProxy};
}

export {FAILURE_MESSAGE, INVALID_QUESTION_MESSAGE, MAX_QUESTION_LENGTH};
