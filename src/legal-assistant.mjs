import {findLocalLegalAnswer} from './local-legal-search.mjs';
import {StrictLegalGatekeeper} from './local-legal-gatekeeper.mjs';

export const MAX_QUESTION_LENGTH = 200;
export const LOCAL_LEGAL_RECORD_COUNT = 2;
export const POLLINATIONS_ENDPOINT = 'https://text.pollinations.ai/';
const MAX_RESPONSE_BYTES = 12_000;
const EMPTY_MESSAGE = 'اكتب سؤالك أولًا. · Scrivi prima la tua domanda.';
const TOO_LONG_MESSAGE = 'السؤال أطول من الحد المسموح: 200 حرف. · La domanda supera il limite di 200 caratteri.';
const NOT_FOUND_MESSAGE = 'لا توجد إجابة مطابقة في قاعدة الأسئلة المحلية الحالية؛ لن أخمّن. تغطي القاعدة الموثقة السرعة والأفضلية عند التقاطعات، مع تعريف محلي موثق للتوقف المؤقت والوقوف. · Non trovo una risposta corrispondente nella base locale attuale; non indovino. La base verificata copre velocità e precedenza agli incroci, con una definizione locale documentata di fermata e sosta.';
const CONSENT_MESSAGE = 'لم يُرسل السؤال إلى Pollinations. اختر الوضع السحابي لهذا السؤال فقط إذا رغبت في إرسال نصه إلى الخدمة. · La domanda non è stata inviata a Pollinations. Se vuoi inviarla, scegli la modalità Cloud per questa domanda.';
const CLOUD_UNAVAILABLE_MESSAGE = 'تعذر الوصول إلى Pollinations الآن؛ لم أتمكن من الحصول على مسودة سحابية. · Pollinations non è raggiungibile al momento; non è stato possibile ottenere una bozza cloud.';
const CLOUD_PROMPT_PREFIX = 'Sei un assistente didattico per il Codice della Strada italiano. Non sei un consulente legale. Rispondi in modo breve e prudente. Se la domanda è in arabo, rispondi prima in arabo e poi in italiano. Non inventare norme o numeri di articolo; se non sei sicuro, dichiaralo e invita a controllare la fonte ufficiale vigente. Domanda: ';

function isArabic(text) {
  return /[\u0600-\u06ff]/u.test(text);
}

function isStopOrParkingQuestion(text) {
  const terms = text.toLocaleLowerCase('it').normalize('NFKD').replace(/\p{M}/gu, '').split(/[^\p{L}\p{N}]+/u);
  return terms.some(term => ['sosta', 'soste', 'sostare', 'fermata', 'fermate', 'parcheggio', 'parcheggiare', 'ركن', 'توقف', 'وقوف'].includes(term));
}

function stopOrParkingAnswer(question) {
  const answerIt = 'La fermata è una sospensione temporanea per consentire la salita o discesa delle persone, o per altre esigenze di brevissima durata; il conducente deve restare presente e pronto a ripartire. La sosta è una sospensione protratta nel tempo, con possibilità che il conducente si allontani (art. 157, comma 1, lettere b–c, Codice della Strada).';
  const answerAr = 'الوقوف المؤقت (fermata) هو توقف لفترة قصيرة لصعود الأشخاص أو نزولهم، أو لحاجة وجيزة جدًا؛ ويجب أن يبقى السائق حاضرًا ومستعدًا للانطلاق. أما الوقوف المطوّل (sosta) فهو توقف يستمر مدة أطول مع إمكانية ابتعاد السائق (المادة 157، الفقرة 1، البندان b وc من قانون السير).';
  return {
    kind: 'answer',
    recordId: 'art-157-fermata-sosta',
    category: 'fermata-sosta',
    answer: isArabic(question) ? answerAr : answerIt,
    sources: [{
      name: 'ACI — Codice della Strada',
      url: 'https://www.aci.it/fileadmin/cds/art-157.php',
      reference: 'Art. 157, comma 1, lettere b–c'
    }]
  };
}

async function readBoundedText(response) {
  const declaredLength = Number(response.headers?.get?.('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_RESPONSE_BYTES) throw new Error('response-too-large');
  const reader = response.body?.getReader?.();
  if (!reader) {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > MAX_RESPONSE_BYTES) throw new Error('response-too-large');
    return text;
  }
  const decoder = new TextDecoder();
  const parts = [];
  let bytes = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_RESPONSE_BYTES) {
        try { await reader.cancel(); } catch {}
        throw new Error('response-too-large');
      }
      parts.push(decoder.decode(value, {stream: true}));
    }
    parts.push(decoder.decode());
    return parts.join('');
  } finally {
    reader.releaseLock?.();
  }
}

export function createLocalLegalAssistantService() {
  const gatekeeper = new StrictLegalGatekeeper();

  async function initLegalAssistant() {
    return true;
  }

  async function askLegalAssistant(userQuestion) {
    const question = typeof userQuestion === 'string' ? userQuestion.trim() : '';
    if (!question) return {kind: 'invalid', answer: EMPTY_MESSAGE, sources: []};
    if ([...question].length > MAX_QUESTION_LENGTH) {
      return {kind: 'invalid', answer: TOO_LONG_MESSAGE, sources: []};
    }
    const entry = findLocalLegalAnswer(question);
    if (entry) {
      const integrity = gatekeeper.enforceLegalIntegrity(question, entry);
      if (!integrity.ok) return {kind: 'not-found', answer: NOT_FOUND_MESSAGE, sources: []};
      const validatedEntry = integrity.record;
      return {
        kind: 'answer',
        recordId: validatedEntry.id,
        category: validatedEntry.category,
        answer: isArabic(question) ? validatedEntry.answer_ar : validatedEntry.answer_it,
        sources: validatedEntry.sources
      };
    }
    if (isStopOrParkingQuestion(question)) return stopOrParkingAnswer(question);
    return {kind: 'not-found', answer: NOT_FOUND_MESSAGE, sources: []};
  }

  return {initLegalAssistant, askLegalAssistant, getLastFailure: () => null};
}

export function createLegalAssistantService({
  localAssistant = createLocalLegalAssistantService(),
  fetchImpl = (...args) => globalThis.fetch(...args),
  timeoutMs = 15_000,
  AbortControllerImpl = globalThis.AbortController
} = {}) {
  let lastFailure = null;

  async function initLegalAssistant() {
    try { return await localAssistant.initLegalAssistant() === true; } catch { return false; }
  }

  async function askLegalAssistant(userQuestion, {allowCloud = false, signal, mode} = {}) {
    if (mode === 'cloud') {
      const question = typeof userQuestion === 'string' ? userQuestion.trim() : '';
      if (!question) return {kind: 'invalid', answer: EMPTY_MESSAGE, sources: []};
      if ([...question].length > MAX_QUESTION_LENGTH) {
        return {kind: 'invalid', answer: TOO_LONG_MESSAGE, sources: []};
      }
      if (allowCloud !== true) {
        return {kind: 'consent-required', answer: CONSENT_MESSAGE, sources: []};
      }
    } else {
      const localResult = await localAssistant.askLegalAssistant(userQuestion);
      if (mode === 'local' || localResult?.kind !== 'not-found') return localResult;
    }
    if (allowCloud !== true) {
      return {kind: 'consent-required', answer: CONSENT_MESSAGE, sources: []};
    }
    if (typeof userQuestion !== 'string' || [...userQuestion.trim()].length > MAX_QUESTION_LENGTH || !userQuestion.trim()) {
      return localResult;
    }
    if (typeof fetchImpl !== 'function') {
      lastFailure = 'unavailable';
      return {kind: 'unavailable', answer: CLOUD_UNAVAILABLE_MESSAGE, sources: []};
    }
    if (signal?.aborted) return {kind: 'cancelled', answer: '', sources: []};

    const controller = typeof AbortControllerImpl === 'function' ? new AbortControllerImpl() : null;
    const effectiveTimeoutMs = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 15_000;
    let timer;
    let onExternalAbort = null;
    try {
      let resolveCancellation;
      const cancellationPromise = typeof signal?.addEventListener === 'function'
        ? new Promise(resolve => { resolveCancellation = resolve; })
        : null;
      onExternalAbort = () => {
        if (controller) controller.abort();
        resolveCancellation?.({kind: 'cancelled'});
      };
      if (cancellationPromise) {
        signal.addEventListener('abort', onExternalAbort, {once: true});
        if (signal.aborted) {
          onExternalAbort();
          lastFailure = null;
          return {kind: 'cancelled', answer: '', sources: []};
        }
      }

      const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => {
          if (controller) controller.abort();
          const error = new Error('request-timeout');
          error.code = 'request-timeout';
          reject(error);
        }, effectiveTimeoutMs);
      });

      const requestPromise = (async () => {
        const question = userQuestion.trim();
        const prompt = `${CLOUD_PROMPT_PREFIX}${question}`;
        const response = await fetchImpl(`${POLLINATIONS_ENDPOINT}${encodeURIComponent(prompt)}`, {
          method: 'GET',
          mode: 'cors',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          redirect: 'error',
          ...(controller ? {signal: controller.signal} : {})
        });
        if (!response?.ok || !/^text\/plain(?:\s*;|$)/iu.test(response.headers?.get?.('content-type') || '')) {
          return {failure: 'http-or-content-type'};
        }
        const answer = (await readBoundedText(response)).trim();
        if (!answer || [...answer].length > MAX_RESPONSE_BYTES) {
          return {failure: 'empty-or-large-response'};
        }
        return {answer};
      })();

      const races = [requestPromise, timeoutPromise];
      if (cancellationPromise) races.push(cancellationPromise);
      const outcome = await Promise.race(races);
      if (outcome?.kind === 'cancelled') {
        lastFailure = null;
        return {kind: 'cancelled', answer: '', sources: []};
      }
      if (outcome?.failure) {
        lastFailure = outcome.failure;
        return {kind: 'unavailable', answer: CLOUD_UNAVAILABLE_MESSAGE, sources: []};
      }
      lastFailure = null;
      return {kind: 'ai', answer: outcome.answer, sources: [], verified: false, provider: 'Pollinations Free API Classic'};
    } catch (error) {
      lastFailure = error?.message === 'response-too-large' ? 'empty-or-large-response' : 'network-or-timeout';
      return {kind: 'unavailable', answer: CLOUD_UNAVAILABLE_MESSAGE, sources: []};
    } finally {
      if (controller) controller.abort();
      if (timer) clearTimeout(timer);
      if (onExternalAbort && typeof signal?.removeEventListener === 'function') {
        signal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  return {initLegalAssistant, askLegalAssistant, getLastFailure: () => lastFailure};
}

const legalAssistantService = createLegalAssistantService();
export const initLegalAssistant = legalAssistantService.initLegalAssistant;
export const askLegalAssistant = legalAssistantService.askLegalAssistant;
