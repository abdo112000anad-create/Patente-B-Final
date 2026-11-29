import {createLegalProxyClient, ANDROID_ONLY_MESSAGE, AUTH_REQUIRED_MESSAGE, FAILURE_MESSAGE, INVALID_QUESTION_MESSAGE, MAX_QUESTION_LENGTH} from './legal-proxy-client.mjs';

export {MAX_QUESTION_LENGTH};
export const LEGAL_ASSISTANT_PROVIDER = 'groq-server-only';
// No provider API key or model choice is accepted from the APK.
export const GROQ_PROXY_SUPPORTED = true;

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
    if (!question || [...question].length > MAX_QUESTION_LENGTH) return null;
    if (!(await initLegalAssistant())) return null;
    const answer = await client.askLegalProxy(question);
    if (!answer || answer === FAILURE_MESSAGE) return null;
    if (answer === AUTH_REQUIRED_MESSAGE || answer === ANDROID_ONLY_MESSAGE || answer === INVALID_QUESTION_MESSAGE) {
      return {kind: 'unavailable', answer, sources: []};
    }
    return {kind: 'ai', answer, sources: []};
  }

  return {initLegalAssistant, askLegalAssistant, getLastFailure: () => null};
}

export const createProxyLegalAssistantService = createLegalAssistantService;
