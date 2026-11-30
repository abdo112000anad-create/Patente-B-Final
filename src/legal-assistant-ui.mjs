import {askLegalAssistant, initLegalAssistant, MAX_QUESTION_LENGTH} from './legal-assistant.mjs';

const GREETING = 'أهلًا! أبدأ بالإجابات المحلية ذات المصادر. إذا لم أجد جوابًا محليًا، لن أرسل السؤال إلى أي خدمة خارجية إلا بعد تفعيل موافقة الإرسال. · Ciao! Inizio dalle risposte locali con fonti. Se non trovo una risposta locale, non invierò la domanda a un servizio esterno senza il tuo consenso.';
const NOT_READY_MESSAGE = 'المساعد المحلي غير متاح الآن. لم يُرسل سؤالك إلى أي خدمة. · L’assistente locale non è disponibile. La domanda non è stata inviata ad alcun servizio.';
const REQUEST_ERROR_MESSAGE = 'تعذر الحصول على إجابة الآن. · Non è stato possibile ottenere una risposta.';
const REQUEST_CANCELLED_MESSAGE = 'أُلغي الطلب عند إغلاق المحادثة. · Richiesta annullata alla chiusura della chat.';
const CLOUD_DRAFT_NOTICE = 'مسودة مولّدة من خدمة خارجية، وليست إجابة قانونية موثقة؛ تحقّق من النص الرسمي الحالي قبل الاعتماد عليها. · Bozza generata da un servizio esterno, non è una risposta legale verificata; controlla il testo ufficiale vigente prima di farvi affidamento.';
const ALLOWED_SOURCE_HOSTS = new Set(['www.normattiva.it', 'normattiva.it', 'aci.gov.it', 'www.aci.it']);

function isArabic(text) {
  return /[\u0600-\u06ff]/u.test(text);
}

function safeSourceUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && ALLOWED_SOURCE_HOSTS.has(url.hostname.toLowerCase()) ? url.href : null;
  } catch {
    return null;
  }
}

export function initializeLegalAssistantUI({
  documentRef = globalThis.document,
  assistant = {initLegalAssistant, askLegalAssistant},
  isAvailable = () => true
} = {}) {
  const fab = documentRef?.querySelector('#legalAssistantFab');
  const dialog = documentRef?.querySelector('#legalAssistantDialog');
  const closeButton = documentRef?.querySelector('#legalAssistantClose');
  const form = documentRef?.querySelector('#legalAssistantForm');
  const input = documentRef?.querySelector('#legalAssistantInput');
  const cloudConsent = documentRef?.querySelector('#legalAssistantCloudConsent');
  const sendButton = documentRef?.querySelector('#legalAssistantSend');
  const history = documentRef?.querySelector('#legalAssistantHistory');
  const status = documentRef?.querySelector('#legalAssistantStatus');
  const characterCount = documentRef?.querySelector('#legalAssistantCharacterCount');
  if (!fab || !dialog || !closeButton || !form || !input || !sendButton || !history) {
    return {setVisible() {}};
  }

  let sending = false;
  let welcomed = false;
  let initializing = false;
  let readinessWarningShown = false;
  let requestGeneration = 0;
  let activeRequestController = null;
  let activePendingMessage = null;

  function scrollToLatest() {
    history.scrollTop = history.scrollHeight;
  }

  function appendMessage(role, text) {
    const message = documentRef.createElement('article');
    message.className = `legal-assistant-message is-${role}`;
    message.dataset.role = role;
    const label = documentRef.createElement('strong');
    label.className = 'legal-assistant-message-label';
    label.textContent = role === 'user' ? 'أنت · Tu' : 'المساعد التعليمي · Assistente didattico';
    const content = documentRef.createElement('p');
    content.className = 'legal-assistant-message-text';
    content.lang = isArabic(text) ? 'ar' : 'it';
    content.dir = 'auto';
    content.textContent = text;
    message.append(label, content);
    history.append(message);
    scrollToLatest();
    return message;
  }

  function renderResult(message, result) {
    const content = message.querySelector('.legal-assistant-message-text');
    const answer = typeof result === 'string' ? result : result?.answer;
    const safeAnswer = typeof answer === 'string' && answer.trim() ? answer : REQUEST_ERROR_MESSAGE;
    content.textContent = safeAnswer;
    content.lang = isArabic(safeAnswer) ? 'ar' : 'it';
    message.dataset.state = result?.kind === 'unavailable' || result?.kind === 'error' ? 'error' : 'complete';
    message.setAttribute('aria-busy', 'false');
    const sources = Array.isArray(result?.sources) ? result.sources : [];
    for (const source of sources) {
      const href = safeSourceUrl(source?.url);
      if (!href || typeof source?.name !== 'string' || !source.name.trim()) continue;
      content.append(documentRef.createElement('br'));
      const link = documentRef.createElement('a');
      link.href = href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = `المصدر · Fonte: ${source.name}${source.reference ? ` (${source.reference})` : ''}`;
      content.append(link);
    }
    if (result?.kind === 'ai') {
      content.append(documentRef.createElement('br'));
      const note = documentRef.createElement('small');
      note.className = 'legal-assistant-unverified-note';
      note.textContent = CLOUD_DRAFT_NOTICE;
      content.append(note);
    }
    scrollToLatest();
  }

  function updateSendButton() {
    sendButton.disabled = sending || !input.value.trim() || [...input.value].length > MAX_QUESTION_LENGTH;
  }

  function cancelCurrentRequest() {
    requestGeneration += 1;
    if (activeRequestController) activeRequestController.abort();
    activeRequestController = null;
    if (activePendingMessage?.dataset.state === 'pending') {
      const content = activePendingMessage.querySelector('.legal-assistant-message-text');
      if (content) content.textContent = REQUEST_CANCELLED_MESSAGE;
      activePendingMessage.dataset.state = 'cancelled';
      activePendingMessage.setAttribute('aria-busy', 'false');
      scrollToLatest();
    }
    activePendingMessage = null;
    sending = false;
    history.setAttribute('aria-busy', 'false');
    if (status) status.textContent = '';
    updateSendButton();
  }

  function updateCharacterCount() {
    if (characterCount) characterCount.textContent = `${[...input.value].length}/${MAX_QUESTION_LENGTH}`;
    updateSendButton();
  }

  async function prepareAssistant() {
    if (initializing) return;
    initializing = true;
    if (status) status.textContent = 'جارٍ تجهيز قاعدة الإجابات المحلية… · Preparazione delle risposte locali…';
    let ready = false;
    try { ready = await assistant.initLegalAssistant(); } catch {}
    initializing = false;
    if (status && dialog.open && !sending) {
      status.textContent = ready ? '' : NOT_READY_MESSAGE;
      if (!ready && !readinessWarningShown) {
        appendMessage('assistant', NOT_READY_MESSAGE);
        readinessWarningShown = true;
      }
    }
  }

  function openDialog() {
    if (!dialog.open) dialog.showModal();
    if (!welcomed) {
      appendMessage('assistant', GREETING);
      welcomed = true;
    }
    void prepareAssistant();
    input.focus({preventScroll: true});
  }

  fab.addEventListener('click', openDialog);
  closeButton.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (cloudConsent) cloudConsent.checked = false;
    cancelCurrentRequest();
  });
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  input.addEventListener('input', updateCharacterCount);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending) return;
    const question = input.value.trim();
    if (!question || [...question].length > MAX_QUESTION_LENGTH) return;

    const allowCloud = cloudConsent?.checked === true;
    if (cloudConsent) cloudConsent.checked = false;
    const requestId = ++requestGeneration;
    const requestController = typeof AbortController === 'function' ? new AbortController() : null;
    activeRequestController = requestController;
    sending = true;
    updateSendButton();
    appendMessage('user', question);
    input.value = '';
    updateCharacterCount();
    if (status) status.textContent = allowCloud
      ? 'جارٍ البحث محليًا ثم السحابي بموافقتك… · Ricerca locale e poi cloud con consenso…'
      : 'جارٍ البحث في الإجابات المحلية فقط… · Ricerca locale…';
    const pending = appendMessage('assistant', 'جارٍ البحث… · Ricerca…');
    pending.dataset.state = 'pending';
    pending.setAttribute('aria-busy', 'true');
    activePendingMessage = pending;
    history.setAttribute('aria-busy', 'true');
    try {
      const ready = await assistant.initLegalAssistant();
      if (requestId !== requestGeneration || !dialog.open) return;
      const options = {allowCloud};
      if (requestController) options.signal = requestController.signal;
      const result = ready ? await assistant.askLegalAssistant(question, options) : NOT_READY_MESSAGE;
      if (requestId !== requestGeneration || !dialog.open) return;
      renderResult(pending, result);
      if (status) status.textContent = '';
    } catch {
      if (requestId !== requestGeneration || !dialog.open) return;
      renderResult(pending, {kind: 'error', answer: REQUEST_ERROR_MESSAGE});
      if (status) status.textContent = '';
      console.warn('Legal assistant UI request failed.');
    } finally {
      if (requestId === requestGeneration) {
        if (activeRequestController === requestController) activeRequestController = null;
        if (activePendingMessage === pending) activePendingMessage = null;
        sending = false;
        history.setAttribute('aria-busy', 'false');
        updateSendButton();
      }
    }
  });

  updateCharacterCount();
  return {
    setVisible(visible) {
      let available = false;
      try { available = isAvailable() === true; } catch {}
      fab.hidden = !visible || !available;
      if ((!visible || !available) && dialog.open) dialog.close();
    }
  };
}
