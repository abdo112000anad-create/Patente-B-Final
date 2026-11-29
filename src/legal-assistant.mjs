import {findLocalLegalAnswer} from './local-legal-search.mjs';
import {StrictLegalGatekeeper} from './local-legal-gatekeeper.mjs';

export const MAX_QUESTION_LENGTH = 200;
export const LOCAL_LEGAL_RECORD_COUNT = 2;
const EMPTY_MESSAGE = 'اكتب سؤالك أولًا. · Scrivi prima la tua domanda.';
const TOO_LONG_MESSAGE = 'السؤال أطول من الحد المسموح: 200 حرف. · La domanda supera il limite di 200 caratteri.';
const NOT_FOUND_MESSAGE = 'لا توجد إجابة مطابقة في قاعدة الأسئلة المحلية الحالية؛ لن أخمّن. تغطي القاعدة الآن موضوعي السرعة والأفضلية عند التقاطعات فقط. · Non trovo una risposta corrispondente nella base locale attuale; non indovino. Al momento copre solo velocità e precedenza agli incroci.';

function isArabic(text) {
  return /[\u0600-\u06ff]/u.test(text);
}

export function createLegalAssistantService() {
  const gatekeeper = new StrictLegalGatekeeper();

  async function initLegalAssistant() {
    // The active assistant uses a JSON database bundled into the app package; it needs no network or credentials.
    return true;
  }

  async function askLegalAssistant(userQuestion) {
    const question = typeof userQuestion === 'string' ? userQuestion.trim() : '';
    if (!question) return {kind: 'invalid', answer: EMPTY_MESSAGE, sources: []};
    if ([...question].length > MAX_QUESTION_LENGTH) {
      return {kind: 'invalid', answer: TOO_LONG_MESSAGE, sources: []};
    }
    const entry = findLocalLegalAnswer(question);
    if (!entry) return {kind: 'not-found', answer: NOT_FOUND_MESSAGE, sources: []};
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

  return {initLegalAssistant, askLegalAssistant, getLastFailure: () => null};
}

const legalAssistantService = createLegalAssistantService();
export const initLegalAssistant = legalAssistantService.initLegalAssistant;
export const askLegalAssistant = legalAssistantService.askLegalAssistant;
