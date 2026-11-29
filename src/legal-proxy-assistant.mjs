import {createLegalProxyClient, MAX_QUESTION_LENGTH} from './legal-proxy-client.mjs';

export {MAX_QUESTION_LENGTH};
export const LEGAL_ASSISTANT_MODEL = 'gemini-3.8-flash';
export const LEGAL_ASSISTANT_FALLBACK_MODEL = 'gemini-3.5-flash-lite';
// Gemini calls are made only by the server-side Worker. No API key or direct client fallback exists.
export const GROQ_FALLBACK_ENABLED = false;

const NOT_READY_MESSAGE = 'عذرًا، المساعد الآمن غير مهيأ بعد. لم يُرسل سؤالك إلى أي خدمة.';
const REQUEST_ERROR_MESSAGE = 'تعذر الاتصال بالمساعد الآمن. تحقق من الاتصال وإعداد الخدمة ثم أعد المحاولة.';
const runtime = {
  appCheckPlugin: null,
  proxyPlugin: null,
  getIdToken: null,
  isAndroidNative: null
};

export function configureLegalAssistantProxy({appCheckPlugin, proxyPlugin, getIdToken, isAndroidNative} = {}) {
  if (appCheckPlugin !== undefined) runtime.appCheckPlugin = appCheckPlugin;
  if (proxyPlugin !== undefined) runtime.proxyPlugin = proxyPlugin;
  if (getIdToken !== undefined) runtime.getIdToken = getIdToken;
  if (isAndroidNative !== undefined) runtime.isAndroidNative = isAndroidNative;
}

export function createLegalAssistantService({
  endpoint = () => globalThis.PATENTEB_CONFIG?.legalAssistantProxyEndpoint || '',
  appCheckPlugin = () => runtime.appCheckPlugin,
  proxyPlugin = () => runtime.proxyPlugin,
  getIdToken = () => runtime.getIdToken?.(),
  isAndroidNative = () => runtime.isAndroidNative?.() === true
} = {}) {
  const client = createLegalProxyClient({endpoint, appCheckPlugin, proxyPlugin, getIdToken, isAndroidNative});

  async function initLegalAssistant() {
    try {
      return isAndroidNative() === true && client.isConfigured();
    } catch { return false; }
  }

  async function askLegalAssistant(userQuestion) {
    const question = typeof userQuestion === 'string' ? userQuestion.trim() : '';
    if (!question) return 'اكتب سؤالك أولًا. · Scrivi prima la tua domanda.';
    if ([...question].length > MAX_QUESTION_LENGTH) {
      return 'السؤال أطول من الحد المسموح: 200 حرف. · La domanda supera il limite di 200 caratteri.';
    }
    if (!(await initLegalAssistant())) return NOT_READY_MESSAGE;
    const answer = await client.askLegalProxy(question);
    return answer || REQUEST_ERROR_MESSAGE;
  }

  return {initLegalAssistant, askLegalAssistant, getLastFailure: () => null};
}

export const createProxyLegalAssistantService = createLegalAssistantService;

const legalAssistantService = createLegalAssistantService();
export const initLegalAssistant = legalAssistantService.initLegalAssistant;
export const askLegalAssistant = legalAssistantService.askLegalAssistant;
