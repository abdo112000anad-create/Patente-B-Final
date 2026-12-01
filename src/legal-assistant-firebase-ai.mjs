import {SYSTEM_PROMPT} from './legal-assistant-system-prompt.mjs';

export const FIREBASE_AI_MODEL = 'gemini-3.8-flash';
export const MAX_MULTIMODAL_FILES = 4;
export const MAX_MULTIMODAL_FILE_BYTES = 8 * 1024 * 1024;
export const MAX_MULTIMODAL_TOTAL_BYTES = 12 * 1024 * 1024;
export const MULTIMODAL_ERROR_MESSAGE = 'عذرًا، تعذر تحليل المرفق الآن. تحقق من الاتصال وإعداد Firebase AI ثم أعد المحاولة.';

const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const AUDIO_TYPES = new Set(['audio/aac', 'audio/flac', 'audio/mp3', 'audio/m4a', 'audio/mpeg', 'audio/mpga', 'audio/mp4', 'audio/opus', 'audio/pcm', 'audio/wav', 'audio/webm']);
const MIME_BY_EXTENSION = new Map([
  ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.png', 'image/png'], ['.webp', 'image/webp'],
  ['.pdf', 'application/pdf'], ['.txt', 'text/plain'],
  ['.aac', 'audio/aac'], ['.flac', 'audio/flac'], ['.mp3', 'audio/mpeg'], ['.m4a', 'audio/m4a'],
  ['.mp4a', 'audio/mp4'], ['.mpga', 'audio/mpga'], ['.opus', 'audio/opus'], ['.wav', 'audio/wav'], ['.webm', 'audio/webm']
]);

export function supportedAttachmentMimeType(file) {
  const given = String(file?.type || '').toLowerCase().split(';', 1)[0].trim();
  if (IMAGE_TYPES.has(given) || AUDIO_TYPES.has(given) || given === 'application/pdf' || given === 'text/plain') return given;
  const name = String(file?.name || '').toLowerCase();
  const extension = name.match(/\.[a-z0-9]+$/u)?.[0];
  return MIME_BY_EXTENSION.get(extension) || '';
}

export function validateMultimodalFiles(files) {
  const list = Array.from(files || []);
  if (!list.length) return {ok: true, files: [], totalBytes: 0};
  if (list.length > MAX_MULTIMODAL_FILES) return {ok: false, error: 'يمكن إرفاق 4 ملفات كحد أقصى في الرسالة.'};
  let totalBytes = 0;
  let audioCount = 0;
  const normalized = [];
  for (const file of list) {
    const mimeType = supportedAttachmentMimeType(file);
    if (!mimeType) return {ok: false, error: 'الملف غير مدعوم. استخدم صورة PNG/JPEG/WebP أو PDF أو TXT أو مقطعًا صوتيًا مدعومًا.'};
    const size = Number(file?.size);
    if (!Number.isFinite(size) || size < 0 || size > MAX_MULTIMODAL_FILE_BYTES) return {ok: false, error: 'حجم الملف الواحد يجب ألا يتجاوز 8 ميغابايت.'};
    totalBytes += size;
    if (AUDIO_TYPES.has(mimeType)) audioCount += 1;
    normalized.push({file, mimeType});
  }
  if (totalBytes > MAX_MULTIMODAL_TOTAL_BYTES) return {ok: false, error: 'إجمالي المرفقات يجب ألا يتجاوز 12 ميغابايت لتناسب حد Firebase.'};
  if (audioCount > 1) return {ok: false, error: 'يدعم الطلب مقطعًا صوتيًا واحدًا فقط؛ أزل المقاطع الإضافية.'};
  return {ok: true, files: normalized, totalBytes};
}

export function readFileAsBase64(file, {FileReaderImpl = globalThis.FileReader, signal} = {}) {
  if (typeof FileReaderImpl !== 'function') return Promise.reject(new Error('file-reader-unavailable'));
  if (signal?.aborted) return Promise.reject(new Error('file-read-aborted'));
  return new Promise((resolve, reject) => {
    const reader = new FileReaderImpl();
    let settled = false;
    const cleanup = () => signal?.removeEventListener?.('abort', onAbort);
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      callback(value);
    };
    const onAbort = () => {
      try { reader.abort(); } catch {}
      finish(reject, new Error('file-read-aborted'));
    };
    reader.onerror = () => finish(reject, new Error('file-read-failed'));
    reader.onabort = () => finish(reject, new Error('file-read-aborted'));
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      const comma = dataUrl.indexOf(',');
      if (comma < 0 || !dataUrl.slice(0, comma).startsWith('data:')) {
        finish(reject, new Error('invalid-file-data'));
        return;
      }
      finish(resolve, dataUrl.slice(comma + 1));
    };
    signal?.addEventListener?.('abort', onAbort, {once: true});
    if (signal?.aborted) {
      onAbort();
      return;
    }
    try { reader.readAsDataURL(file); } catch { finish(reject, new Error('file-read-failed')); }
  });
}

export async function analyzeImage(base64Image, userText, {model, mimeType = 'image/jpeg', signal} = {}) {
  try {
    if (!model || typeof model.generateContent !== 'function' || !String(base64Image || '')) throw new Error('firebase-ai-model-unavailable');
    const result = await model.generateContent([
      {text: String(userText || 'حلّل هذه الصورة واشرح محتواها بالعربية ببساطة.')},
      {inlineData: {data: String(base64Image), mimeType}}
    ], signal ? {signal} : undefined);
    return String(result?.response?.text?.() || '').trim() || MULTIMODAL_ERROR_MESSAGE;
  } catch {
    return MULTIMODAL_ERROR_MESSAGE;
  }
}

export function createFirebaseAIModelProvider({firebaseConfig, firebaseAppCheck, isNative = () => true} = {}) {
  let modelPromise = null;
  let appPromise = null;
  let appCheckPromise = null;
  const getFirebaseApp = async () => {
    if (appPromise) return appPromise;
    appPromise = (async () => {
      if (!firebaseConfig?.apiKey || !firebaseConfig?.projectId || !firebaseConfig?.appId) throw new Error('firebase-config-unavailable');
      const appSdk = await import('firebase/app');
      const appName = 'patenteb-arabic-v28';
      return appSdk.getApps().find(candidate => candidate.name === appName) || appSdk.initializeApp(firebaseConfig, appName);
    })().catch(error => {
      appPromise = null;
      throw error;
    });
    return appPromise;
  };
  const initializeAppCheck = async () => {
    if (!isNative()) return;
    if (!firebaseAppCheck || typeof firebaseAppCheck.initialize !== 'function' || typeof firebaseAppCheck.getToken !== 'function') throw new Error('native-app-check-unavailable');
    if (!appCheckPromise) {
      appCheckPromise = (async () => {
        await firebaseAppCheck.initialize();
        await firebaseAppCheck.setTokenAutoRefreshEnabled?.({enabled: true});
        const app = await getFirebaseApp();
        const checkSdk = await import('firebase/app-check');
        try {
          checkSdk.getAppCheck(app);
        } catch {
          checkSdk.initializeAppCheck(app, {
            provider: new checkSdk.CustomProvider({getToken: () => firebaseAppCheck.getToken({forceRefresh: false})}),
            isTokenAutoRefreshEnabled: true
          });
        }
      })().catch(error => {
        appCheckPromise = null;
        throw error;
      });
    }
    await appCheckPromise;
  };
  const getFirebaseAIModel = async () => {
    if (modelPromise) return modelPromise;
    modelPromise = (async () => {
      const [app, aiSdk] = await Promise.all([getFirebaseApp(), import('firebase/ai')]);
      await initializeAppCheck();
      const ai = aiSdk.getAI(app, {backend: new aiSdk.GoogleAIBackend()});
      return aiSdk.getGenerativeModel(ai, {model: FIREBASE_AI_MODEL, systemInstruction: SYSTEM_PROMPT});
    })().catch(error => {
      modelPromise = null;
      throw error;
    });
    return modelPromise;
  };
  getFirebaseAIModel.initializeAppCheck = initializeAppCheck;
  return getFirebaseAIModel;
}

export async function analyzeMultimodalFiles(question, files, {model, fileReaderImpl = globalThis.FileReader, signal} = {}) {
  const validation = validateMultimodalFiles(files);
  if (!validation.ok) throw new Error('unsupported-or-large-attachment');
  if (!validation.files.length || !model || typeof model.generateContent !== 'function') throw new Error('firebase-ai-model-unavailable');
  const fileParts = await Promise.all(validation.files.map(async ({file, mimeType}) => ({
    type: 'inlineData',
    inlineData: {data: await readFileAsBase64(file, {FileReaderImpl: fileReaderImpl, signal}), mimeType}
  })));
  if (signal?.aborted) throw new Error('multimodal-request-aborted');
  const prompt = String(question || 'حلّل المرفق واشرحه بالعربية ببساطة.');
  if (validation.files.length === 1 && IMAGE_TYPES.has(validation.files[0].mimeType)) {
    return analyzeImage(fileParts[0].inlineData.data, prompt, {model, mimeType: fileParts[0].inlineData.mimeType, signal});
  }
  const result = await model.generateContent([...fileParts, {text: prompt}], signal ? {signal} : undefined);
  const answer = String(result?.response?.text?.() || '').trim();
  if (!answer) throw new Error('empty-multimodal-response');
  return answer;
}
