import {askLegalAssistant, initLegalAssistant} from './legal-assistant.mjs';
import {MAX_MULTIMODAL_FILE_BYTES, validateMultimodalFiles} from './legal-assistant-firebase-ai.mjs';

const REQUEST_ERROR_MESSAGE = 'تعذر الحصول على إجابة الآن. · Non è stato possibile ottenere una risposta.';
const REQUEST_CANCELLED_MESSAGE = 'أُلغي الطلب. · Richiesta annullata.';
const DICTATION_FAILED_MESSAGE = 'تعذر تحويل الصوت إلى نص. · Riconoscimento vocale non disponibile.';
const MIC_DENIED_MESSAGE = 'يلزم السماح باستخدام الميكروفون للإملاء. · Consenti l’uso del microfono per dettare.';
const DICTATION_CANCELLED_MESSAGE = 'أُلغي الإملاء. · Dettatura annullata.';
const ATTACHMENT_ONLY_PROMPT = 'حلّل المرفق واشرحه بالعربية ببساطة.';
const SPEECH_UNAVAILABLE_MESSAGE = 'تشغيل الصوت غير متاح في هذا الجهاز.';
const RECORDING_UNAVAILABLE_MESSAGE = 'تسجيل الصوت غير متاح؛ يمكنك إرفاق مقطع صوتي من ملفات الجهاز.';
const ALLOWED_ACI_HOST = 'aci.gov.it';
const ALLOWED_LEGACY_ACI_HOST = 'www.aci.it';
const ALLOWED_NORMATTIVA_HOST = 'www.normattiva.it';
const ACI_ARTICLE_PATH = /^\/codice-della-strada\/art-\d{1,3}(?:-bis)?\/$/iu;
const ACI_LEGACY_ARTICLE_157_PATH = '/fileadmin/cds/art-157.php';
const NORMATTIVA_ROAD_ARTICLE_QUERY = /^\?urn:nir:stato:decreto\.legislativo:1992-04-30;285~art\d+(?:!vig=)?$/u;

export function speakText(text, windowRef = globalThis.window, {onStart = () => {}, onEnd = () => {}} = {}) {
  const SpeechUtterance = windowRef?.SpeechSynthesisUtterance || globalThis.SpeechSynthesisUtterance;
  if (!windowRef?.speechSynthesis || typeof SpeechUtterance !== 'function') return false;
  windowRef.speechSynthesis.cancel();
  const message = new SpeechUtterance(String(text || ''));
  message.lang = 'ar-EG';
  message.rate = 0.9;
  message.onstart = () => { try { onStart(); } catch {} };
  message.onend = () => { try { onEnd(); } catch {} };
  message.onerror = () => { try { onEnd(); } catch {} };
  windowRef.speechSynthesis.speak(message);
  return true;
}

function isArabic(text) {
  return /[\u0600-\u06ff]/u.test(text);
}

function safeSourceUrl(value, {allowBundledNormattiva = false} = {}) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.hash) return null;
    if (url.hostname.toLowerCase() === ALLOWED_ACI_HOST && !url.search && ACI_ARTICLE_PATH.test(url.pathname)) return url.href;
    if (url.hostname.toLowerCase() === ALLOWED_LEGACY_ACI_HOST && !url.search && url.pathname === ACI_LEGACY_ARTICLE_157_PATH) return url.href;
    if (allowBundledNormattiva && url.hostname.toLowerCase() === ALLOWED_NORMATTIVA_HOST && url.pathname === '/uri-res/N2Ls' && NORMATTIVA_ROAD_ARTICLE_QUERY.test(url.search)) return url.href;
    return null;
  } catch {
    return null;
  }
}

export function initializeLegalAssistantUI({
  documentRef = globalThis.document,
  windowRef = globalThis.window,
  assistant = {initLegalAssistant, askLegalAssistant},
  getLessonContext = () => ({}),
  isAvailable = () => true,
  checkAudioAvailability = null
} = {}) {
  const fab = documentRef?.querySelector('#legalAssistantFab');
  const dialog = documentRef?.querySelector('#legalAssistantDialog');
  const closeButton = documentRef?.querySelector('#legalAssistantClose');
  const form = documentRef?.querySelector('#legalAssistantForm');
  const input = documentRef?.querySelector('#legalAssistantInput');
  const attachButton = documentRef?.querySelector('#legalAssistantAttach');
  const fileInput = documentRef?.querySelector('#legalAssistantFileInput');
  const recordButton = documentRef?.querySelector('#legalAssistantRecord');
  const attachmentPreview = documentRef?.querySelector('#legalAssistantAttachmentPreview');
  const clearAttachmentsButton = documentRef?.querySelector('#legalAssistantClearAttachments');
  const dictateButton = documentRef?.querySelector('#legalAssistantDictate');
  const sendButton = documentRef?.querySelector('#legalAssistantSend');
  const history = documentRef?.querySelector('#legalAssistantHistory');
  const status = documentRef?.querySelector('#legalAssistantStatus');
  const quotaDisplay = documentRef?.querySelector('#legalAssistantQuota');
  const quotaNotice = documentRef?.querySelector('#legalAssistantQuotaNotice');
  if (!fab || !dialog || !closeButton || !form || !input || !sendButton || !history) return {setVisible() {}};

  let sending = false;
  let dictating = false;
  let quotaStatus = null;
  let quotaUnavailable = false;
  let selectedAttachments = [];
  let requestGeneration = 0;
  let dialogGeneration = 0;
  let activeRequestController = null;
  let recordingPending = false;
  let mediaRecorder = null;
  let recordingStream = null;
  let recordingChunks = [];
  let recordingBytes = 0;
  let recordingDiscarded = false;
  let recordingFailed = false;
  let activeRecognition = null;
  let activeSpeechButton = null;
  let speechGeneration = 0;

  function scrollToLatest() {
    history.scrollTop = history.scrollHeight;
  }

  function appendSourceLinks(content, sources) {
    for (const source of Array.isArray(sources) ? sources : []) {
      const bundled = source?.bundled === true;
      if (!bundled && source?.retrieved !== true) continue;
      const href = safeSourceUrl(source?.url, {allowBundledNormattiva: bundled});
      if (!href) continue;
      content.append(documentRef.createElement('br'));
      const link = documentRef.createElement('a');
      link.href = href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = bundled
        ? `${String(source.name || 'مصدر قانوني محلي').trim()} · ${String(source.reference || '').trim()}`
        : `${String(source.name || 'ACI').trim()} · Art. ${String(source.number || '').trim()}`;
      content.append(link);
    }
  }

  function appendMessage(role, text, sources = [], attachments = []) {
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
    if (attachments.length) {
      const attachmentList = documentRef.createElement('div');
      attachmentList.className = 'legal-assistant-message-attachments';
      for (const attachment of attachments) {
        const item = documentRef.createElement('span');
        item.className = 'legal-assistant-attachment-chip';
        item.textContent = String(attachment.name || 'مرفق');
        attachmentList.append(item);
      }
      message.append(attachmentList);
    }
    if (role === 'assistant') {
      const speakButton = documentRef.createElement('button');
      speakButton.type = 'button';
      speakButton.className = 'legal-assistant-speak';
      speakButton.setAttribute('aria-label', 'استمع إلى الرد بالعربية');
      speakButton.title = 'استمع إلى الرد · Ascolta la risposta';
      speakButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4h3l4 3V7l-4 3H4Z"></path><path d="M15 9a4 4 0 0 1 0 6m2.5-8.5a7.5 7.5 0 0 1 0 11"></path></svg>';
      speakButton.setAttribute('aria-pressed', 'false');
      speakButton.addEventListener('click', async () => {
        if (activeSpeechButton === speakButton) {
          stopAssistantSpeech();
          return;
        }
        stopAssistantSpeech();
        const speechId = ++speechGeneration;
        activeSpeechButton = speakButton;
        speakButton.setAttribute('aria-pressed', 'true');
        if (status) status.textContent = 'جارٍ تشغيل الرد بالعربية…';
        if (typeof checkAudioAvailability === 'function') {
          let audioAvailable = false;
          try { audioAvailable = await checkAudioAvailability('ar-EG') === true; } catch {}
          if (speechId !== speechGeneration) return;
          if (!audioAvailable) {
            activeSpeechButton = null;
            speakButton.setAttribute('aria-pressed', 'false');
            if (status) status.textContent = `${SPEECH_UNAVAILABLE_MESSAGE} يمكنك متابعة الكتابة والإرسال نصيًا.`;
            return;
          }
        }
        let nativeSpoken = false;
        if (typeof assistant.speakArabic === 'function') {
          try { nativeSpoken = await assistant.speakArabic(text) === true; } catch {}
        }
        if (speechId !== speechGeneration) return;
        if (nativeSpoken) {
          activeSpeechButton = null;
          speakButton.setAttribute('aria-pressed', 'false');
          if (status) status.textContent = '';
          return;
        }
        const finishBrowserSpeech = () => {
          if (speechId !== speechGeneration) return;
          activeSpeechButton = null;
          speakButton.setAttribute('aria-pressed', 'false');
          if (status) status.textContent = '';
        };
        const started = speakText(text, windowRef, {
          onStart: () => { if (speechId === speechGeneration && status) status.textContent = ''; },
          onEnd: finishBrowserSpeech
        });
        if (!started) {
          activeSpeechButton = null;
          speakButton.setAttribute('aria-pressed', 'false');
          if (status) status.textContent = SPEECH_UNAVAILABLE_MESSAGE;
        }
      });
      message.append(speakButton);
    }
    history.append(message);
    scrollToLatest();
    return message;
  }

  function updateControls() {
    const recording = mediaRecorder?.state === 'recording';
    const captureBusy = recording || recordingPending;
    const mediaExhausted = quotaUnavailable || (Number.isFinite(Number(quotaStatus?.mediaRemaining)) && Number(quotaStatus.mediaRemaining) <= 0);
    const selectedQuotaExhausted = selectedAttachments.length > 0 && mediaExhausted;
    sendButton.disabled = sending || dictating || captureBusy || selectedQuotaExhausted || (!input.value.trim() && !selectedAttachments.length);
    if (attachButton) attachButton.disabled = sending || dictating || captureBusy || mediaExhausted;
    if (fileInput) fileInput.disabled = sending || dictating || captureBusy || mediaExhausted;
    if (dictateButton) dictateButton.disabled = sending || dictating || captureBusy;
    if (recordButton) {
      recordButton.disabled = sending || dictating || recordingPending || mediaExhausted;
      recordButton.classList?.toggle('is-recording', recording);
      recordButton.setAttribute('aria-pressed', String(recording));
      recordButton.setAttribute('aria-label', recording ? 'إيقاف تسجيل الملاحظة الصوتية' : 'تسجيل ملاحظة صوتية');
      recordButton.title = recording ? 'إيقاف التسجيل · Stop recording' : 'تسجيل ملاحظة صوتية · Registra una nota vocale';
    }
    input.disabled = sending;
  }

  function applyQuotaStatus(value) {
    if (value && typeof value.mediaRemaining === 'number' && Number.isFinite(value.mediaRemaining)) {
      quotaStatus = {
        ...value,
        mediaRemaining: Math.max(0, Math.floor(value.mediaRemaining))
      };
      quotaUnavailable = false;
      if (quotaDisplay) quotaDisplay.textContent = `الأسئلة النصية لا حد يوميًا لها داخل التطبيق؛ المرفقات المتبقية اليوم: ${quotaStatus.mediaRemaining}`;
      if (quotaNotice) {
        const mediaExhausted = quotaStatus.mediaRemaining === 0;
        quotaNotice.hidden = !mediaExhausted;
        quotaNotice.textContent = mediaExhausted ? 'بلغ حد المرفقات اليومي؛ يمكنك متابعة الأسئلة النصية.' : '';
      }
    }
    updateControls();
  }

  async function refreshQuota() {
    if (typeof assistant.getQuotaStatus !== 'function') return;
    if (quotaDisplay && !quotaStatus) quotaDisplay.textContent = 'جارٍ التحقق من حد المرفقات اليومي…';
    try {
      const current = await assistant.getQuotaStatus();
      if (current) applyQuotaStatus(current);
    } catch {
      quotaStatus = null;
      quotaUnavailable = true;
      if (quotaDisplay) quotaDisplay.textContent = 'تعذر التحقق من حد المرفقات؛ الأسئلة النصية تظل متاحة.';
      if (quotaNotice) {
        quotaNotice.hidden = false;
        quotaNotice.textContent = 'تعذر التحقق من حصة المرفقات؛ أُوقفت المرفقات مؤقتًا. الأسئلة النصية تظل متاحة وقد تُرسل إلى Pollinations عبر رابط الطلب.';
      }
      updateControls();
    }
  }

  function updateAttachmentPreview() {
    if (!attachmentPreview) return;
    attachmentPreview.textContent = selectedAttachments.map(file => String(file.name || 'مرفق')).join(' · ');
    attachmentPreview.hidden = selectedAttachments.length === 0;
    if (clearAttachmentsButton) clearAttachmentsButton.hidden = selectedAttachments.length === 0;
  }

  function clearAttachments() {
    selectedAttachments = [];
    if (fileInput) fileInput.value = '';
    updateAttachmentPreview();
    updateControls();
  }

  function stopRecordingTracks() {
    const stream = recordingStream;
    recordingStream = null;
    for (const track of stream?.getTracks?.() || []) {
      try { track.stop(); } catch {}
    }
  }

  function finishRecording(recorder) {
    const chunks = recordingChunks;
    const mimeType = String(recorder?.mimeType || chunks.find(chunk => chunk?.type)?.type || 'audio/webm').split(';', 1)[0].toLowerCase();
    const keepRecording = !recordingDiscarded && !recordingFailed && recordingBytes > 0 && dialog.open;
    stopRecordingTracks();
    if (mediaRecorder === recorder) mediaRecorder = null;
    recordingChunks = [];
    const recordedBytes = recordingBytes;
    recordingBytes = 0;
    recordingDiscarded = false;
    recordingFailed = false;
    if (keepRecording) {
      const FileCtor = windowRef?.File || globalThis.File;
      if (typeof FileCtor !== 'function') {
        if (status) status.textContent = RECORDING_UNAVAILABLE_MESSAGE;
      } else {
        const extension = mimeType.includes('mp4') || mimeType.includes('m4a') ? 'm4a' : 'webm';
        const file = new FileCtor(chunks, `voice-note-${Date.now()}.${extension}`, {type: mimeType});
        const validation = validateMultimodalFiles([...selectedAttachments, file]);
        if (!validation.ok) {
          if (status) status.textContent = validation.error;
        } else if (recordedBytes > MAX_MULTIMODAL_FILE_BYTES) {
          if (status) status.textContent = 'تجاوز التسجيل حد 8 ميغابايت؛ لم يُرفق.';
        } else {
          selectedAttachments.push(file);
          updateAttachmentPreview();
          if (status) status.textContent = 'أُضيفت الملاحظة الصوتية إلى الرسالة.';
        }
      }
    }
    updateControls();
  }

  function discardRecording() {
    recordingDiscarded = true;
    const recorder = mediaRecorder;
    if (recorder && recorder.state !== 'inactive') {
      try { recorder.stop(); } catch { stopRecordingTracks(); mediaRecorder = null; }
    } else {
      stopRecordingTracks();
      mediaRecorder = null;
      recordingChunks = [];
      recordingBytes = 0;
      recordingDiscarded = false;
      recordingFailed = false;
    }
  }

  async function toggleRecording() {
    if (mediaRecorder?.state === 'recording') {
      try { mediaRecorder.stop(); } catch { discardRecording(); }
      return;
    }
    if (recordingPending || sending || dictating) return;
    const MediaRecorderCtor = windowRef?.MediaRecorder || globalThis.MediaRecorder;
    const mediaDevices = windowRef?.navigator?.mediaDevices;
    if (typeof MediaRecorderCtor !== 'function' || typeof mediaDevices?.getUserMedia !== 'function') {
      if (status) status.textContent = RECORDING_UNAVAILABLE_MESSAGE;
      return;
    }
    recordingPending = true;
    updateControls();
    if (status) status.textContent = 'جارٍ طلب إذن الميكروفون…';
    try {
      const stream = await mediaDevices.getUserMedia({audio: true});
      if (!dialog.open) {
        for (const track of stream?.getTracks?.() || []) { try { track.stop(); } catch {} }
        return;
      }
      recordingStream = stream;
      recordingChunks = [];
      recordingBytes = 0;
      recordingDiscarded = false;
      recordingFailed = false;
      let mimeType = '';
      if (typeof MediaRecorderCtor.isTypeSupported === 'function') {
        mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(type => MediaRecorderCtor.isTypeSupported(type)) || '';
        if (!mimeType) throw new Error('recording-format-unavailable');
      }
      const recorder = mimeType ? new MediaRecorderCtor(stream, {mimeType}) : new MediaRecorderCtor(stream);
      mediaRecorder = recorder;
      recorder.ondataavailable = event => {
        const chunk = event?.data;
        if (!chunk || !Number(chunk.size)) return;
        recordingChunks.push(chunk);
        recordingBytes += Number(chunk.size) || 0;
        if (recordingBytes > MAX_MULTIMODAL_FILE_BYTES) {
          recordingFailed = true;
          if (status) status.textContent = 'تجاوز التسجيل حد 8 ميغابايت؛ أوقفته.';
          try { recorder.stop(); } catch {}
        }
      };
      recorder.onerror = () => {
        recordingFailed = true;
        if (status) status.textContent = RECORDING_UNAVAILABLE_MESSAGE;
        try { recorder.stop(); } catch { stopRecordingTracks(); mediaRecorder = null; updateControls(); }
      };
      recorder.onstop = () => finishRecording(recorder);
      recorder.start(750);
      if (status) status.textContent = 'جارٍ تسجيل الملاحظة الصوتية… اضغط الميكروفون لإيقافها.';
    } catch (error) {
      stopRecordingTracks();
      mediaRecorder = null;
      recordingChunks = [];
      recordingBytes = 0;
      recordingFailed = false;
      if (status) status.textContent = error?.name === 'NotAllowedError' || error?.name === 'SecurityError' ? MIC_DENIED_MESSAGE : RECORDING_UNAVAILABLE_MESSAGE;
    } finally {
      recordingPending = false;
      updateControls();
    }
  }

  function stopAssistantSpeech() {
    speechGeneration += 1;
    const wasActive = Boolean(activeSpeechButton);
    if (activeSpeechButton) activeSpeechButton.setAttribute('aria-pressed', 'false');
    activeSpeechButton = null;
    if (wasActive) {
      try { windowRef?.speechSynthesis?.cancel(); } catch {}
      if (typeof assistant.stopSpeech === 'function') {
        try { Promise.resolve(assistant.stopSpeech()).catch(() => {}); } catch {}
      }
    }
  }

  function browserDictate() {
    const Recognition = windowRef?.SpeechRecognition || windowRef?.webkitSpeechRecognition;
    if (typeof Recognition !== 'function') return Promise.resolve({status: 'unavailable', text: ''});
    return new Promise(resolve => {
      let settled = false;
      const recognition = new Recognition();
      activeRecognition = recognition;
      recognition.lang = 'ar-EG';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      const finish = result => {
        if (settled) return;
        settled = true;
        if (activeRecognition === recognition) activeRecognition = null;
        resolve(result);
      };
      recognition.onresult = event => {
        const text = String(event?.results?.[0]?.[0]?.transcript || '').trim();
        finish(text ? {status: 'recognized', text} : {status: 'empty', text: ''});
      };
      recognition.onerror = event => {
        const denied = ['not-allowed', 'service-not-allowed'].includes(String(event?.error || ''));
        finish({status: denied ? 'permission-denied' : 'error', text: ''});
      };
      recognition.onend = () => finish({status: 'empty', text: ''});
      try { recognition.start(); } catch { finish({status: 'unavailable', text: ''}); }
    });
  }

  function cancelCurrentRequest() {
    requestGeneration += 1;
    dialogGeneration += 1;
    try { activeRecognition?.abort?.(); } catch {}
    activeRecognition = null;
    discardRecording();
    clearAttachments();
    stopAssistantSpeech();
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
    void refreshQuota();
    input.focus({preventScroll: true});
  }

  fab.addEventListener('click', openDialog);
  closeButton.addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', cancelCurrentRequest);
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
  input.addEventListener('input', updateControls);
  attachButton?.addEventListener('click', () => fileInput?.click());
  recordButton?.addEventListener('click', () => toggleRecording());
  clearAttachmentsButton?.addEventListener('click', clearAttachments);
  fileInput?.addEventListener('change', () => {
    const chosen = Array.from(fileInput.files || []);
    const validation = validateMultimodalFiles(chosen);
    if (!validation.ok) {
      selectedAttachments = [];
      fileInput.value = '';
      if (status) status.textContent = validation.error;
    } else {
      selectedAttachments = validation.files.map(item => item.file);
      if (status) status.textContent = '';
    }
    updateAttachmentPreview();
    updateControls();
  });

  dictateButton?.addEventListener('click', async () => {
    if (sending || dictating) return;
    dictating = true;
    const dictationId = dialogGeneration;
    if (status) status.textContent = 'جارٍ تحويل الكلام إلى نص… · Riconoscimento vocale…';
    updateControls();
    try {
      let result;
      try {
        result = typeof assistant.dictate === 'function' ? await assistant.dictate() : {status: 'unavailable', text: ''};
      } catch {
        result = {status: 'unavailable', text: ''};
      }
      if (dictationId !== dialogGeneration || !dialog.open) return;
      let recognized = typeof result === 'string' ? result : String(result?.text || '');
      let resultStatus = typeof result === 'string' ? (recognized.trim() ? 'recognized' : 'empty') : result?.status;
      if (resultStatus === 'unavailable' || resultStatus === 'error') {
        const fallback = await browserDictate();
        if (dictationId !== dialogGeneration || !dialog.open) return;
        if (fallback.status !== 'unavailable') {
          result = fallback;
          recognized = String(fallback.text || '');
          resultStatus = fallback.status;
        }
      }
      if (resultStatus === 'recognized' && recognized.trim()) {
        input.value = recognized.trim();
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
    if (sending || dictating || recordingPending || mediaRecorder?.state === 'recording') return;
    const question = input.value.trim();
    if (!question && !selectedAttachments.length) return;
    const usesMediaQuota = selectedAttachments.length > 0;
    if (usesMediaQuota && (quotaUnavailable || Number(quotaStatus?.mediaRemaining) <= 0)) {
      if (quotaNotice) {
        quotaNotice.hidden = false;
        quotaNotice.textContent = quotaUnavailable ? 'تعذر التحقق من حصة المرفقات؛ أُوقفت المرفقات مؤقتًا. يمكنك متابعة الأسئلة النصية.' : 'بلغ حد المرفقات اليومي؛ يمكنك متابعة الأسئلة النصية.';
      }
      updateControls();
      return;
    }
    const attachments = selectedAttachments.map(file => ({name: String(file.name || 'مرفق')}));
    const prompt = question || ATTACHMENT_ONLY_PROMPT;

    const requestId = ++requestGeneration;
    const requestController = typeof AbortController === 'function' ? new AbortController() : null;
    activeRequestController = requestController;
    const requestDialogGeneration = dialogGeneration;
    sending = true;
    appendMessage('user', question || ATTACHMENT_ONLY_PROMPT, [], attachments);
    input.value = '';
    if (status) status.textContent = 'جارٍ إنشاء الإجابة… · Preparazione della risposta…';
    history.setAttribute('aria-busy', 'true');
    updateControls();

    try {
      const options = {lessonContext: getLessonContext() || {}};
      if (requestController) options.signal = requestController.signal;
      if (selectedAttachments.length) options.attachments = [...selectedAttachments];
      const result = typeof assistant.askLegalAssistant === 'function'
        ? await assistant.askLegalAssistant(prompt, options)
        : {kind: 'error', answer: REQUEST_ERROR_MESSAGE, sources: []};
      if (requestId !== requestGeneration || requestDialogGeneration !== dialogGeneration || !dialog.open) return;
      if (result?.kind === 'cancelled') return;
      if (result?.quota) applyQuotaStatus(result.quota);
      if (result?.quotaUnavailable && usesMediaQuota) {
        quotaStatus = null;
        quotaUnavailable = true;
        if (quotaDisplay) quotaDisplay.textContent = 'تعذر التحقق من حد المرفقات؛ الأسئلة النصية تظل متاحة.';
        if (quotaNotice) { quotaNotice.hidden = false; quotaNotice.textContent = 'تعذر التحقق من حصة المرفقات؛ أُوقفت المرفقات مؤقتًا. يمكنك متابعة الأسئلة النصية.'; }
      }
      const answer = typeof result === 'string' ? result : String(result?.answer || REQUEST_ERROR_MESSAGE);
      appendMessage('assistant', answer, result?.sources);
      const lastMessage = history.children?.[history.children.length - 1];
      if (lastMessage && (result?.kind === 'unavailable' || result?.kind === 'error' || result?.kind === 'quota-exceeded')) lastMessage.dataset.state = 'error';
      else if (lastMessage) lastMessage.dataset.state = 'complete';
      if (status) status.textContent = '';
      clearAttachments();
    } catch {
      if (requestId !== requestGeneration || requestDialogGeneration !== dialogGeneration || !dialog.open) return;
      const message = appendMessage('assistant', REQUEST_ERROR_MESSAGE);
      message.dataset.state = 'error';
      if (status) status.textContent = '';
      clearAttachments();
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
