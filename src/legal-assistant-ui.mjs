import {askLegalAssistant, initLegalAssistant, MAX_QUESTION_LENGTH} from './legal-assistant.mjs';

const REQUEST_ERROR_MESSAGE = 'تعذر الحصول على إجابة الآن. · Non è stato possibile ottenere una risposta.';
const REQUEST_CANCELLED_MESSAGE = 'أُلغي الطلب. · Richiesta annullata.';
const DICTATION_FAILED_MESSAGE = 'تعذر تحويل الصوت إلى نص. · Riconoscimento vocale non disponibile.';
const MIC_DENIED_MESSAGE = 'يلزم السماح باستخدام الميكروفون للإملاء. · Consenti l’uso del microfono per dettare.';
const DICTATION_CANCELLED_MESSAGE = 'أُلغي الإملاء. · Dettatura annullata.';
const ALLOWED_ACI_HOST = 'aci.gov.it';
const ACI_ARTICLE_PATH = /^\/codice-della-strada\/art-\d{1,3}(?:-bis)?\/$/iu;

function isArabic(text) {
  return /[\u0600-\u06ff]/u.test(text);
}

function safeSourceUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.hostname.toLowerCase() === ALLOWED_ACI_HOST && !url.search && !url.hash && ACI_ARTICLE_PATH.test(url.pathname)
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export function initializeLegalAssistantUI({
  documentRef = globalThis.document,
  assistant = {initLegalAssistant, askLegalAssistant},
  getLessonContext = () => ({}),
  isAvailable = () => true
} = {}) {
  const fab = documentRef?.querySelector('#legalAssistantFab');
  const dialog = documentRef?.querySelector('#legalAssistantDialog');
  const closeButton = documentRef?.querySelector('#legalAssistantClose');
  const form = documentRef?.querySelector('#legalAssistantForm');
  const input = documentRef?.querySelector('#legalAssistantInput');
  const dictateButton = documentRef?.querySelector('#legalAssistantDictate');
  const sendButton = documentRef?.querySelector('#legalAssistantSend');
  const history = documentRef?.querySelector('#legalAssistantHistory');
  const status = documentRef?.querySelector('#legalAssistantStatus');
  if (!fab || !dialog || !closeButton || !form || !input || !sendButton || !history) return {setVisible() {}};

  let sending = false;
  let dictating = false;
  let requestGeneration = 0;
  let dialogGeneration = 0;
  let activeRequestController = null;

  function scrollToLatest() {
    history.scrollTop = history.scrollHeight;
  }

  function appendSourceLinks(content, sources) {
    for (const source of Array.isArray(sources) ? sources : []) {
      if (source?.retrieved !== true) continue;
      const href = safeSourceUrl(source?.url);
      if (!href) continue;
      content.append(documentRef.createElement('br'));
      const link = documentRef.createElement('a');
      link.href = href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = `${String(source.name || 'ACI').trim()} · Art. ${String(source.number || '').trim()}`;
      content.append(link);
    }
  }

  function appendMessage(role, text, sources = []) {
    const message = documentRef.createElement('article');
    message.className = `legal-assistant-message is-${role}`;
    message.dataset.role = role;
    message.setAttribute('aria-label', role === 'user' ? 'سؤال المستخدم · Domanda dell’utente' : 'إجابة المساعد · Risposta dell’assistente');
    const content = documentRef.createElement('div');
    content.className = 'legal-assistant-message-text';
    content.lang = isArabic(text) ? 'ar' : 'it';
    content.dir = 'auto';
    content.textContent = text;
    message.append(content);
    appendSourceLinks(content, sources);
    history.append(message);
    scrollToLatest();
    return message;
  }

  function updateControls() {
    const length = [...input.value].length;
    sendButton.disabled = sending || dictating || !input.value.trim() || length > MAX_QUESTION_LENGTH;
    if (dictateButton) dictateButton.disabled = sending || dictating;
    input.disabled = sending;
  }

  function cancelCurrentRequest() {
    requestGeneration += 1;
    dialogGeneration += 1;
    if (activeRequestController) activeRequestController.abort();
    activeRequestController = null;
    sending = false;
    dictating = false;
    history.setAttribute('aria-busy', 'false');
    if (status) status.textContent = '';
    updateControls();
  }

  function openDialog() {
    if (!dialog.open) dialog.showModal();
    dialogGeneration += 1;
    input.focus({preventScroll: true});
  }

  fab.addEventListener('click', openDialog);
  closeButton.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', cancelCurrentRequest);
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  input.addEventListener('input', updateControls);

  dictateButton?.addEventListener('click', async () => {
    if (sending || dictating || typeof assistant.dictate !== 'function') {
      if (typeof assistant.dictate !== 'function' && status) status.textContent = DICTATION_FAILED_MESSAGE;
      return;
    }
    dictating = true;
    const dictationId = dialogGeneration;
    if (status) status.textContent = 'جارٍ تحويل الكلام إلى نص… · Riconoscimento vocale…';
    updateControls();
    try {
      const result = await assistant.dictate();
      if (dictationId !== dialogGeneration || !dialog.open) return;
      const recognized = typeof result === 'string' ? result : String(result?.text || '');
      const resultStatus = typeof result === 'string' ? (recognized.trim() ? 'recognized' : 'empty') : result?.status;
      if (resultStatus === 'recognized' && recognized.trim()) {
        input.value = recognized.trim().slice(0, MAX_QUESTION_LENGTH);
        if (status) status.textContent = '';
        updateControls();
        input.focus({preventScroll: true});
        return;
      }
      if (status) {
        status.textContent = resultStatus === 'permission-denied' ? MIC_DENIED_MESSAGE
          : resultStatus === 'cancelled' ? DICTATION_CANCELLED_MESSAGE
            : DICTATION_FAILED_MESSAGE;
      }
    } catch {
      if (dictationId === dialogGeneration && status) status.textContent = DICTATION_FAILED_MESSAGE;
    } finally {
      if (dictationId === dialogGeneration) {
        dictating = false;
        updateControls();
      }
    }
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending || dictating) return;
    const question = input.value.trim();
    if (!question || [...question].length > MAX_QUESTION_LENGTH) return;

    const requestId = ++requestGeneration;
    const requestController = typeof AbortController === 'function' ? new AbortController() : null;
    activeRequestController = requestController;
    const requestDialogGeneration = dialogGeneration;
    sending = true;
    appendMessage('user', question);
    input.value = '';
    if (status) status.textContent = 'جارٍ إنشاء الإجابة… · Preparazione della risposta…';
    history.setAttribute('aria-busy', 'true');
    updateControls();

    try {
      const ready = typeof assistant.initLegalAssistant !== 'function' || await assistant.initLegalAssistant();
      if (requestId !== requestGeneration || requestDialogGeneration !== dialogGeneration || !dialog.open) return;
      const options = {lessonContext: getLessonContext() || {}};
      if (requestController) options.signal = requestController.signal;
      const result = ready && typeof assistant.askLegalAssistant === 'function'
        ? await assistant.askLegalAssistant(question, options)
        : {kind: 'error', answer: REQUEST_ERROR_MESSAGE, sources: []};
      if (requestId !== requestGeneration || requestDialogGeneration !== dialogGeneration || !dialog.open) return;
      if (result?.kind === 'cancelled') return;
      const answer = typeof result === 'string' ? result : String(result?.answer || REQUEST_ERROR_MESSAGE);
      appendMessage('assistant', answer, result?.sources);
      const lastMessage = history.children?.[history.children.length - 1];
      if (lastMessage && (result?.kind === 'unavailable' || result?.kind === 'error')) lastMessage.dataset.state = 'error';
      else if (lastMessage) lastMessage.dataset.state = 'complete';
      if (status) status.textContent = '';
    } catch {
      if (requestId !== requestGeneration || requestDialogGeneration !== dialogGeneration || !dialog.open) return;
      const message = appendMessage('assistant', REQUEST_ERROR_MESSAGE);
      message.dataset.state = 'error';
      if (status) status.textContent = '';
      console.warn('Legal assistant UI request failed.');
    } finally {
      if (requestId === requestGeneration) {
        if (activeRequestController === requestController) activeRequestController = null;
        sending = false;
        history.setAttribute('aria-busy', 'false');
        updateControls();
      }
    }
  });

  updateControls();
  return {
    setVisible(visible) {
      let available = false;
      try { available = isAvailable() === true; } catch {}
      fab.hidden = !visible || !available;
      if ((!visible || !available) && dialog.open) dialog.close();
    }
  };
}
