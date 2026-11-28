import {getApps, initializeApp} from 'firebase/app';
import {getAI, getGenerativeModel, GoogleAIBackend} from 'firebase/ai';
import {firebaseConfig} from './firebase-config.mjs';

export const MAX_QUESTION_LENGTH = 200;
export const LEGAL_ASSISTANT_MODEL = 'gemini-3.8-flash';
export const LEGAL_ASSISTANT_FALLBACK_MODEL = 'gemini-3.5-flash-lite';
// Groq fallback intentionally remains inactive: a browser bundle cannot safely hold a Groq API key.
// No server-side Groq secret or paid backend has been approved or configured.
export const GROQ_FALLBACK_ENABLED = false;

const NOT_READY_MESSAGE = 'عذرًا، المساعد غير مهيأ حاليًا. يلزم إعداد Firebase AI Logic ووسيلة App Check لهذا المشروع قبل إرسال الأسئلة.';
const REQUEST_ERROR_MESSAGE = 'تعذر الاتصال بمساعد Gemini عبر Firebase AI Logic. تحقق من الاتصال وإعداد الخدمة وApp Check ثم أعد المحاولة.';

const firebaseSdk = {getApps, initializeApp, getAI, getGenerativeModel, GoogleAIBackend};

function safeErrorCode(error) {
  return typeof error?.code === 'string' ? error.code : 'unknown';
}

function isRateLimitError(error) {
  const status = error?.customErrorData?.status ?? error?.status ?? error?.response?.status;
  return Number(status) === 429;
}

export function createLegalAssistantService({
  sdk = firebaseSdk,
  config = firebaseConfig,
  fetchImpl = (...args) => globalThis.fetch(...args),
  contextPath = '/assets/codice_strada_summary.txt'
} = {}) {
  let generativeModel = null;
  let fallbackModel = null;
  let initializationPromise = null;
  let lastFailure = null;

  async function initLegalAssistant() {
    if (generativeModel) return true;
    if (initializationPromise) return initializationPromise;

    initializationPromise = (async () => {
      try {
        if (!config?.apiKey || !config?.projectId || !config?.appId) {
          throw new Error('Firebase web app configuration is incomplete.');
        }
        const contextResponse = await fetchImpl(contextPath, {
          headers: {Accept: 'text/plain'}
        });
        if (!contextResponse?.ok) {
          throw new Error(`Legal context could not be loaded (${contextResponse?.status ?? 'network error'}).`);
        }
        const trafficRulesText = await contextResponse.text();
        if (!trafficRulesText.trim()) throw new Error('Legal context is empty.');

        const appName = 'patente-b-legal-assistant';
        const existingApp = sdk.getApps().find(app => app.name === appName);
        const app = existingApp || sdk.initializeApp(config, appName);
        const ai = sdk.getAI(app, {backend: new sdk.GoogleAIBackend()});
        const systemInstruction = `
أنت مساعد تعليمي لقواعد المرور الإيطالية وامتحان Patente B، ولست محاميًا ولا جهة رسمية.
أجب بالعربية أو الإيطالية بحسب لغة السؤال، بلغة واضحة ومختصرة، واذكر مثالًا عمليًا حين يفيد.
اعتمد على ملخص القواعد المرفق أدناه. لا تخترع أرقام مواد أو استثناءات أو حدودًا أو روابط، ولا تعمم قاعدة لها شروط. إذا لم يغطِّ الملخص السؤال أو كان الحكم يعتمد على تعديل حديث أو حالة شخصية، صرّح بأنك لا تستطيع تأكيده وأحِل المستخدم إلى النص الرسمي الموحّد على Normattiva أو إلى جهة مختصة.
لا تقدم استشارة قانونية شخصية ولا توجّه السائق إلى استخدام الهاتف أثناء القيادة. إذا كان السؤال خارج قوانين المرور الإيطالية أو التعلّم لرخصة B، اعتذر بلطف وبيّن نطاقك.
المحتوى تعليمي غير رسمي، وقد يتغير القانون. لا تدّعِ أن الاتصال أو الاستشهاد تم التحقق منه في الوقت الحقيقي.

ملخص القواعد ومصادرها:
${trafficRulesText}
`;
        const systemInstructionContent = {
          role: 'system',
          parts: [{text: systemInstruction}]
        };
        const modelOptions = {
          systemInstruction: systemInstructionContent,
          generationConfig: {temperature: 0.2, maxOutputTokens: 500}
        };

        const primary = sdk.getGenerativeModel(ai, {
          ...modelOptions,
          model: LEGAL_ASSISTANT_MODEL
        });
        const fallback = sdk.getGenerativeModel(ai, {
          ...modelOptions,
          model: LEGAL_ASSISTANT_FALLBACK_MODEL
        });
        generativeModel = primary;
        fallbackModel = fallback;
        lastFailure = null;
        return true;
      } catch (error) {
        lastFailure = error;
        console.warn('Firebase AI Logic initialization failed:', safeErrorCode(error));
        return false;
      }
    })();

    const initialized = await initializationPromise;
    if (!initialized) initializationPromise = null;
    return initialized;
  }

  async function askLegalAssistant(userQuestion) {
    const question = String(userQuestion ?? '').trim();
    if (!question) return 'اكتب سؤالك أولًا. · Scrivi prima la tua domanda.';
    if (question.length > MAX_QUESTION_LENGTH) {
      return 'السؤال أطول من الحد المسموح: 200 حرف. · La domanda supera il limite di 200 caratteri.';
    }
    if (!generativeModel && !(await initLegalAssistant())) return NOT_READY_MESSAGE;

    try {
      let result;
      try {
        result = await generativeModel.generateContent(question);
      } catch (primaryError) {
        if (!isRateLimitError(primaryError)) throw primaryError;
        // Best-effort only: Firebase AI Logic also has project-wide limits shared across models.
        console.info('Gemini primary model returned HTTP 429; trying the configured fallback once.');
        result = await fallbackModel.generateContent(question);
      }
      const answer = result?.response?.text?.();
      if (typeof answer === 'string' && answer.trim()) {
        lastFailure = null;
        return answer.trim();
      }
      return 'عذرًا، لم أتمكن من صياغة إجابة. · Non sono riuscito a formulare una risposta.';
    } catch (error) {
      lastFailure = error;
      console.warn('Firebase AI Logic request failed:', safeErrorCode(error));
      // Deliberately do not call Groq from the client: its API key would be exposed in the app bundle.
      return REQUEST_ERROR_MESSAGE;
    }
  }

  return {
    initLegalAssistant,
    askLegalAssistant,
    getLastFailure: () => lastFailure
  };
}

const legalAssistantService = createLegalAssistantService();
export const initLegalAssistant = legalAssistantService.initLegalAssistant;
export const askLegalAssistant = legalAssistantService.askLegalAssistant;
