import {findLocalLegalAnswer, LOCAL_LEGAL_DATABASE} from './local-legal-search.mjs';
import {StrictLegalGatekeeper} from './local-legal-gatekeeper.mjs';

export const LIMITED_KNOWLEDGE_WARNING = 'تنبيه: هذه إجابة من قاعدة محلية محدودة؛ راجع المصادر الرسمية.';
export const LOCAL_LEGAL_RECORD_COUNT = LOCAL_LEGAL_DATABASE.length;
export const OUT_OF_SCOPE_MESSAGE = `عذراً، هذا السؤال خارج نطاق قاعدة البيانات الحالية (${LOCAL_LEGAL_RECORD_COUNT} موضوعاً). يرجى مراجعة المصادر الرسمية.`;
const INVALID_MESSAGE = 'اكتب سؤالًا واضحًا عن قواعد المرور الإيطالية.';
const ATTACHMENTS_UNSUPPORTED_MESSAGE = 'المساعد المحلي يقبل الأسئلة النصية فقط؛ أزل المرفقات وأعد المحاولة.';

function isArabic(text) {
  return /[\u0600-\u06ff]/u.test(text);
}

function localAnswer(question) {
  const record = findLocalLegalAnswer(question);
  if (!record) {
    return {kind: 'unavailable', answer: OUT_OF_SCOPE_MESSAGE, sources: [], verified: false, provider: 'Local Knowledge Base'};
  }

  const integrity = new StrictLegalGatekeeper().enforceLegalIntegrity(question, record);
  if (!integrity.ok) {
    return {kind: 'unavailable', answer: OUT_OF_SCOPE_MESSAGE, sources: [], verified: false, provider: 'Local Knowledge Base'};
  }

  return {
    kind: 'local',
    answer: `${LIMITED_KNOWLEDGE_WARNING}\n${isArabic(question) ? record.answer_ar : record.answer_it}`,
    sources: record.sources.map(source => ({...source, bundled: true})),
    verified: false,
    provider: 'Local Knowledge Base',
    recordId: record.id,
    category: record.category
  };
}

export function createLegalAssistantService() {
  return {
    initLegalAssistant: async () => true,
    askLegalAssistant: async (userQuestion, {signal, attachments = []} = {}) => {
      if (signal?.aborted) return {kind: 'cancelled', answer: '', sources: [], verified: false};
      if (Array.isArray(attachments) && attachments.length) {
        return {kind: 'unavailable', answer: ATTACHMENTS_UNSUPPORTED_MESSAGE, sources: [], verified: false, provider: 'Local Knowledge Base'};
      }
      const question = typeof userQuestion === 'string' ? userQuestion.trim() : '';
      if (!question) return {kind: 'invalid', answer: INVALID_MESSAGE, sources: [], verified: false};
      const result = localAnswer(question);
      if (signal?.aborted) return {kind: 'cancelled', answer: '', sources: [], verified: false};
      return result;
    }
  };
}

const legalAssistantService = createLegalAssistantService();
export const initLegalAssistant = legalAssistantService.initLegalAssistant;
export const askLegalAssistant = legalAssistantService.askLegalAssistant;
