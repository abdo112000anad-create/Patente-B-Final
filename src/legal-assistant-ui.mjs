import {askLegalAssistant, initLegalAssistant} from './legal-assistant.mjs';

const REQUEST_ERROR_MESSAGE = 'تعذر عرض الإجابة المحلية الآن. أعد المحاولة.';
const ALLOWED_SOURCE_HOSTS = new Set([
  'aci.gov.it', 'www.aci.it', 'normattiva.it', 'www.normattiva.it',
  'www.gazzettaufficiale.it', 'www.mit.gov.it'
]);

function safeBundledSource(source) {
  if (source?.bundled !== true || typeof source.url !== 'string') return null;
  try {
    const url = new URL(source.url);
    if (url.protocol !== 'https:' || url.username || url.password || !ALLOWED_SOURCE_HOSTS.has(url.hostname.toLowerCase())) return null;
    return url.href;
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
  const sendButton = documentRef?.querySelector('#legalAssistantSend');
  const history = documentRef?.querySelector('#legalAssistantHistory');
  const status = documentRef?.querySelector('#legalAssistantStatus');
  if (!fab || !dialog || !closeButton || !form || !input || !sendButton || !history) return {setVisible() {}};

  let sending = false;
  let requestGeneration = 0;

  function scrollToLatest() {
    history.scrollTop = history.scrollHeight;
  }

  function appendMessage(role, text, sources = []) {
    const message = documentRef.createElement('article');
    message.className = `legal-assistant-message is-${role}`;
    message.dataset.role = role;
    const content = documentRef.createElement('div');
    content.className = 'legal-assistant-message-text';
    content.lang = /[\u0600-\u06ff]/u.test(text) ? 'ar' : 'it';
    content.dir = 'auto';
    content.textContent = text;
    message.append(content);

    for (const source of Array.isArray(sources) ? sources : []) {
      const href = safeBundledSource(source);
      if (!href) continue;
      const link = documentRef.createElement('a');
      link.href = href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = `${String(source.name || 'مصدر رسمي محلي').trim()} · ${String(source.reference || '').trim()}`;
      content.append(documentRef.createElement('br'), link);
    }

    history.append(message);
    scrollToLatest();
    return message;
  }

  function updateControls() {
    sendButton.disabled = sending || !input.value.trim();
    input.disabled = sending;
  }

  function openDialog() {
    if (!dialog.open) dialog.showModal();
    input.focus({preventScroll: true});
  }

  function cancelPending() {
    requestGeneration += 1;
    sending = false;
    history.setAttribute('aria-busy', 'false');
    if (status) status.textContent = '';
    updateControls();
  }

  fab.addEventListener('click', openDialog);
  closeButton.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', cancelPending);
  input.addEventListener('input', updateControls);

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (sending) return;
    const question = input.value.trim();
    if (!question) return;

    const requestId = ++requestGeneration;
    sending = true;
    appendMessage('user', question);
    input.value = '';
    if (status) status.textContent = 'جارٍ البحث في قاعدة المعرفة المحلية…';
    history.setAttribute('aria-busy', 'true');
    updateControls();

    try {
      const result = typeof assistant.askLegalAssistant === 'function'
        ? await assistant.askLegalAssistant(question)
        : {kind: 'error', answer: REQUEST_ERROR_MESSAGE, sources: []};
      if (requestId !== requestGeneration || !dialog.open) return;
      const answer = typeof result === 'string' ? result : String(result?.answer || REQUEST_ERROR_MESSAGE);
      const message = appendMessage('assistant', answer, result?.sources);
      message.dataset.state = result?.kind === 'local' ? 'complete' : result?.kind === 'unavailable' ? 'notice' : 'error';
      if (status) status.textContent = '';
    } catch {
      if (requestId !== requestGeneration || !dialog.open) return;
      const message = appendMessage('assistant', REQUEST_ERROR_MESSAGE);
      message.dataset.state = 'error';
      if (status) status.textContent = '';
    } finally {
      if (requestId === requestGeneration) {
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
