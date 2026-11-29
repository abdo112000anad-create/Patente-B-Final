import {askLegalAssistant, initLegalAssistant, MAX_QUESTION_LENGTH} from './legal-assistant.mjs';

const GREETING = 'أهلًا! اسأل عن قواعد المرور الإيطالية أو تعلّم Patente B. · Ciao! Chiedi delle regole stradali italiane o dello studio per la patente B.';

function isArabic(text) {
  return /[\u0600-\u06ff]/u.test(text);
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
    if (status) status.textContent = 'جارٍ تجهيز المساعد… · Preparazione dell’assistente…';
    const ready = await assistant.initLegalAssistant();
    initializing = false;
    if (status && dialog.open) {
      status.textContent = ready
        ? ''
        : 'المساعد الآمن غير متاح بعد. يلزم إعداد Android App Check وProxy الخادم. · L’assistente sicuro non è ancora configurato: servono App Check Android e il proxy server.';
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
    if (status) status.textContent = 'جارٍ إعداد الإجابة… · Preparazione della risposta…';
    const pending = appendMessage('assistant', 'جارٍ التحقق من السؤال… · Verifica della domanda…');

    try {
      const ready = await assistant.initLegalAssistant();
      const answer = ready
        ? await assistant.askLegalAssistant(question)
        : 'المساعد الآمن غير مهيأ؛ لم يُرسل سؤالك إلى أي خدمة. · L’assistente sicuro non è configurato; la domanda non è stata inviata.';
      pending.querySelector('.legal-assistant-message-text').textContent = answer;
      pending.querySelector('.legal-assistant-message-text').lang = isArabic(answer) ? 'ar' : 'it';
      if (status) status.textContent = '';
    } catch (error) {
      pending.querySelector('.legal-assistant-message-text').textContent = 'حدث خطأ غير متوقع. لم يتم تشغيل خدمة احتياطية. · Si è verificato un errore imprevisto. Non è stato avviato un servizio alternativo.';
      if (status) status.textContent = '';
      console.warn('Legal assistant UI request failed:', error?.name || 'unknown');
    } finally {
      // Keep Send disabled while working and for two seconds after the response is shown.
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
