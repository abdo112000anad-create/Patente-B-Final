import {askLegalAssistant, initLegalAssistant, MAX_QUESTION_LENGTH} from './legal-assistant.mjs';

const GREETING = 'أهلًا! القاعدة المحلية الحالية تغطي السرعة والأفضلية عند التقاطعات فقط. إذا لم أجد تطابقًا، سأخبرك بدل التخمين. · Ciao! La base locale attuale copre solo velocità e precedenza agli incroci. Se non trovo una corrispondenza, te lo dirò invece di indovinare.';
const NOT_READY_MESSAGE = 'المساعد المحلي غير متاح الآن. لم يُرسل سؤالك إلى أي خدمة. · L’assistente locale non è disponibile. La domanda non è stata inviata ad alcun servizio.';
const REQUEST_ERROR_MESSAGE = 'حدث خطأ غير متوقع؛ لم يتم تشغيل خدمة احتياطية. · Si è verificato un errore imprevisto; non è stato avviato alcun servizio alternativo.';
const ALLOWED_SOURCE_HOSTS = new Set(['www.normattiva.it', 'normattiva.it', 'aci.gov.it']);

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
  isAvailable = () => true,
  setTimeoutImpl = (callback, delay) => globalThis.setTimeout(callback, delay)
} = {}) {
  const fab = documentRef?.querySelector('#legalAssistantFab');
  const dialog = documentRef?.querySelector('#legalAssistantDialog');
  const closeButton = documentRef?.querySelector('#legalAssistantClose');
  const form = documentRef?.querySelector('#legalAssistantForm');
  const input = documentRef?.querySelector('#legalAssistantInput');
  const sendButton = documentRef?.querySelector('#legalAssistantSend');
  const history = documentRef?.querySelector('#legalAssistantHistory');
  const status = documentRef?.querySelector('#legalAssistantStatus');
  const characterCount = documentRef?.querySelector('#legalAssistantCharacterCount');
  if (!fab || !dialog || !closeButton || !form || !input || !sendButton || !history) {
    return {setHomeVisible() {}};
  }

  let sending = false;
  let welcomed = false;
  let initializing = false;

  function scrollToLatest() {
    history.scrollTop = history.scrollHeight;
  }

  function appendMessage(role, text) {
    const message = documentRef.createElement('article');
    message.className = `legal-assistant-message is-${role}`;
    message.dataset.role = role;
    const label = documentRef.createElement('strong');
    label.className = 'legal-assistant-message-label';
    label.textContent = role === 'user' ? 'أنت · Tu' : 'المساعد القانوني · Assistente';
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
  }

  function updateSendButton() {
    sendButton.disabled = sending || !input.value.trim() || input.value.length > MAX_QUESTION_LENGTH;
  }

  function updateCharacterCount() {
    if (characterCount) characterCount.textContent = `${input.value.length}/${MAX_QUESTION_LENGTH}`;
    updateSendButton();
  }

  async function prepareAssistant() {
    if (initializing) return;
    initializing = true;
    if (status) status.textContent = 'جارٍ تجهيز قاعدة الأسئلة المحلية… · Preparazione della base locale…';
    let ready = false;
    try { ready = await assistant.initLegalAssistant(); } catch {}
    initializing = false;
    if (status && dialog.open) {
      status.textContent = ready ? '' : NOT_READY_MESSAGE;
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
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  input.addEventListener('input', updateCharacterCount);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending) return;
    const question = input.value.trim();
    if (!question || question.length > MAX_QUESTION_LENGTH) return;

    sending = true;
    updateSendButton();
    appendMessage('user', question);
    input.value = '';
    updateCharacterCount();
    if (status) status.textContent = 'جارٍ البحث في القاعدة المحلية… · Ricerca nella base locale…';
    const pending = appendMessage('assistant', 'جارٍ البحث… · Ricerca…');
    try {
      const ready = await assistant.initLegalAssistant();
      const result = ready ? await assistant.askLegalAssistant(question) : NOT_READY_MESSAGE;
      renderResult(pending, result);
      if (status) status.textContent = '';
    } catch {
      renderResult(pending, REQUEST_ERROR_MESSAGE);
      if (status) status.textContent = '';
      console.warn('Local legal assistant UI request failed.');
    } finally {
      // Keep the existing short cooldown to prevent accidental duplicate submissions.
      await new Promise(resolve => setTimeoutImpl(resolve, 2000));
      sending = false;
      updateSendButton();
    }
  });

  updateCharacterCount();
  return {
    setHomeVisible(visible) {
      let available = false;
      try { available = isAvailable() === true; } catch {}
      fab.hidden = !visible || !available;
      if ((!visible || !available) && dialog.open) dialog.close();
    }
  };
}
