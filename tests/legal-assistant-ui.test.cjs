'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

function fakeElement() {
  return {
    open: false, hidden: false, value: '', checked: false, disabled: false,
    scrollTop: 0, _scrollHeight: 0, _textContent: '', attributes: {}, dataset: {}, files: [],
    classList: {values: new Set(), toggle(name, force) { const enabled = force ?? !this.values.has(name); if (enabled) this.values.add(name); else this.values.delete(name); return enabled; }, contains(name) { return this.values.has(name); }},
    className: '', children: [], listeners: new Map(),
    get scrollHeight() { return this._scrollHeight + this.children.reduce((n, child) => n + 20 + String(child.textContent || '').length, 0); },
    set scrollHeight(value) { this._scrollHeight = Number(value) || 0; },
    get textContent() { return this._textContent + this.children.map(child => String(child.textContent || '')).join(''); },
    set textContent(value) { this._textContent = String(value ?? ''); this.children = []; },
    addEventListener(type, handler) { const list = this.listeners.get(type) || []; list.push(handler); this.listeners.set(type, list); },
    dispatch(type, event = {}) { let result; for (const handler of this.listeners.get(type) || []) result = handler(event); return result; },
    append(...children) { this.children.push(...children); },
    setAttribute(name, value) { this.attributes[name] = String(value); },
    removeAttribute(name) { delete this.attributes[name]; },
    querySelector(selector) { return selector === '.legal-assistant-message-text' ? this.children.find(child => child.className === selector.slice(1)) || null : null; },
    focus() {},
    showModal() { this.open = true; },
    close() { if (!this.open) return; this.open = false; this.dispatch('close'); }
  };
}

async function createHarness(assistant, lessonContext = {titleAr: 'درس تجريبي'}, windowRef = globalThis.window, checkAudioAvailability = null) {
  const {initializeLegalAssistantUI} = await import('../src/legal-assistant-ui.mjs');
  const selectors = [
    '#legalAssistantFab', '#legalAssistantDialog', '#legalAssistantClose', '#legalAssistantForm',
    '#legalAssistantInput', '#legalAssistantAttach', '#legalAssistantFileInput', '#legalAssistantRecord',
    '#legalAssistantAttachmentPreview', '#legalAssistantClearAttachments', '#legalAssistantDictate',
    '#legalAssistantSend', '#legalAssistantHistory', '#legalAssistantStatus',
    '#legalAssistantQuota', '#legalAssistantQuotaNotice'
  ];
  const elements = new Map(selectors.map(selector => [selector, fakeElement()]));
  const documentRef = {
    querySelector: selector => elements.get(selector) || null,
    createElement: tagName => Object.assign(fakeElement(), {tagName: String(tagName).toUpperCase()})
  };
  initializeLegalAssistantUI({documentRef, windowRef, assistant, getLessonContext: () => lessonContext, isAvailable: () => true, checkAudioAvailability});
  return {elements, documentRef};
}

const get = (harness, selector) => harness.elements.get(selector);
const textOf = message => message.querySelector('.legal-assistant-message-text').textContent;

async function submit(harness, question) {
  const input = get(harness, '#legalAssistantInput');
  input.value = question;
  input.dispatch('input');
  return get(harness, '#legalAssistantForm').dispatch('submit', {preventDefault() {}});
}

function open(harness) {
  get(harness, '#legalAssistantFab').dispatch('click');
}

test('opening the single assistant button shows an empty conversation with no greeting or mode choices', async () => {
  const harness = await createHarness({initLegalAssistant: async () => true, askLegalAssistant: async () => ({kind: 'ai', answer: 'x'})});
  open(harness);
  assert.equal(get(harness, '#legalAssistantDialog').open, true);
  assert.equal(get(harness, '#legalAssistantHistory').children.length, 0);
  assert.equal(get(harness, '#legalAssistantStatus').textContent, '');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /id="legalAssistantFab"/u);
  assert.match(html, /id="legalAssistantAttach"/u);
  assert.match(html, /id="legalAssistantRecord"/u);
  assert.match(html, /id="legalAssistantDictate"/u);
  assert.match(html, /id="legalAssistantInput"/u);
  assert.match(html, /Assistente legale/u);
  assert.match(html, /المساعد القانوني/u);
  assert.match(html, /لا تدخل بيانات شخصية أو حساسة/u);
  const disclosure = html.match(/<p id="legalAssistantDataFlowDisclosure"[^>]*>([\s\S]*?)<\/p>/u)?.[1] || '';
  assert.match(disclosure, /بطلب GET/u);
  assert.match(disclosure, /احتمال تخزين عام/u);
  assert.match(disclosure, /Firebase AI Logic/u);
  assert.match(disclosure, /دون سياق الدرس أو المرفقات/u);
  assert.match(disclosure, /لا ضمان للتوفر أو الدقة/u);
  assert.ok(html.indexOf('id="legalAssistantDataFlowDisclosure"') < html.indexOf('id="legalAssistantForm"'));
  assert.doesNotMatch(html, /id="legalAssistantInput"[^>]*required/u);
  assert.doesNotMatch(html, /legalAssistantLocalMode|legalAssistantCloudConsent|mode-switch/u);
  assert.doesNotMatch(html, /مرحبا بك في المساعد|Benvenuto nell’assistente/u);
});

test('text submission displays exactly the user question then the cloud answer and only retrieved official ACI links', async () => {
  const calls = [];
  const assistant = {
    initLegalAssistant: async () => true,
    askLegalAssistant: async (question, options) => {
      calls.push({question, options});
      return {
        kind: 'ai', answer: 'شرح تعليمي واضح ومفصل.', verified: false,
        sources: [
          {name: 'ACI', number: '145', url: 'https://aci.gov.it/codice-della-strada/art-145/', retrieved: true},
          {name: 'ACI storico', number: '157', url: 'https://www.aci.it/fileadmin/cds/art-157.php', retrieved: true},
          {name: 'Fake', number: '999', url: 'https://example.org/fake', retrieved: true},
          {name: 'Not retrieved', number: '40', url: 'https://aci.gov.it/codice-della-strada/art-40/', retrieved: false}
        ]
      };
    }
  };
  const context = {titleAr: 'درس الأولوية'};
  const harness = await createHarness(assistant, context);
  open(harness);
  await submit(harness, 'اشرح درس الأولوية عند التقاطعات');

  const history = get(harness, '#legalAssistantHistory');
  assert.deepEqual(history.children.map(message => message.dataset.role), ['user', 'assistant']);
  assert.match(textOf(history.children[0]), /اشرح درس الأولوية عند التقاطعات/u);
  const answer = history.children[1];
  assert.equal(answer.dataset.state, 'complete');
  assert.match(textOf(answer), /شرح تعليمي واضح ومفصل/u);
  const links = answer.querySelector('.legal-assistant-message-text').children.filter(child => child.tagName === 'A');
  assert.equal(links.length, 2);
  assert.equal(links[0].href, 'https://aci.gov.it/codice-della-strada/art-145/');
  assert.equal(links[1].href, 'https://www.aci.it/fileadmin/cds/art-157.php');
  assert.equal(links[0].rel, 'noopener noreferrer');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].question, 'اشرح درس الأولوية عند التقاطعات');
  assert.equal(calls[0].options.lessonContext, context);
  assert.equal(Object.hasOwn(calls[0].options, 'mode'), false);
  assert.equal(Object.hasOwn(calls[0].options, 'allowCloud'), false);
  assert.equal(history.attributes['aria-busy'], 'false');
  assert.equal(history.scrollTop, history.scrollHeight);
  assert.equal(get(harness, '#legalAssistantStatus').textContent, '');
});

test('sending from the chat form reaches Pollinations with the question but no lesson context', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  let request;
  const assistant = createLegalAssistantService({fetchImpl: async (url, init) => {
    request = {url: String(url), init};
    return new Response('إجابة اختبارية.', {headers: {'content-type': 'text/plain; charset=utf-8'}});
  }});
  const harness = await createHarness(assistant, {titleAr: 'عنوان درس داخلي لا يرسل'});
  open(harness);
  await submit(harness, 'اشرح قاعدة الأولوية');
  assert.equal(request.init.method, 'GET');
  const prompt = decodeURIComponent(new URL(request.url).pathname.slice(1));
  assert.ok(prompt.endsWith('اشرح قاعدة الأولوية'));
  assert.doesNotMatch(prompt, /عنوان درس داخلي لا يرسل/u);
  const history = get(harness, '#legalAssistantHistory');
  assert.deepEqual(history.children.map(message => message.dataset.role), ['user', 'assistant']);
  assert.match(textOf(history.children.at(-1)), /إجابة اختبارية/u);
});

test('local fallback displays only bundled allowlisted official legal references', async () => {
  const assistant = {
    initLegalAssistant: async () => true,
    askLegalAssistant: async () => ({
      kind: 'local',
      answer: 'الحد الأقصى العام المعتاد هو 130 كم/ساعة.',
      sources: [
        {name: 'Normattiva — النص الرسمي الساري', reference: 'Art. 142, commi 1–3', url: 'https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:1992-04-30;285~art142!vig=', bundled: true},
        {name: 'ACI — Art. 142', reference: 'Art. 142', url: 'https://aci.gov.it/codice-della-strada/art-142/', bundled: true},
        {name: 'Impostor', reference: 'Art. 142', url: 'https://www.normattiva.it.evil.example/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:1992-04-30;285~art142!vig=', bundled: true},
        {name: 'Not retrieved cloud source', number: '145', url: 'https://aci.gov.it/codice-della-strada/art-145/', retrieved: false}
      ]
    })
  };
  const harness = await createHarness(assistant);
  open(harness);
  await submit(harness, 'ما الحد الأقصى للسرعة؟');
  const answer = get(harness, '#legalAssistantHistory').children.at(-1);
  const links = answer.querySelector('.legal-assistant-message-text').children.filter(child => child.tagName === 'A');
  assert.equal(answer.dataset.state, 'complete');
  assert.equal(links.length, 2);
  assert.equal(links[0].href, 'https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:1992-04-30;285~art142!vig=');
  assert.match(links[0].textContent, /Normattiva.*Art\. 142/u);
  assert.equal(links[1].href, 'https://aci.gov.it/codice-della-strada/art-142/');
  assert.match(links[1].textContent, /ACI.*Art\. 142/u);
  assert.ok(links.every(link => link.rel === 'noopener noreferrer'));
});

test('pending request does not insert a decorative assistant bubble; it preserves the question and shows the eventual answer', async () => {
  let resolveAnswer;
  const assistant = {
    initLegalAssistant: async () => true,
    askLegalAssistant: () => new Promise(resolve => { resolveAnswer = resolve; })
  };
  const harness = await createHarness(assistant);
  open(harness);
  const pending = submit(harness, 'A chi spetta la precedenza?');
  await new Promise(resolve => setImmediate(resolve));
  const history = get(harness, '#legalAssistantHistory');
  assert.deepEqual(history.children.map(message => message.dataset.role), ['user']);
  assert.equal(history.attributes['aria-busy'], 'true');
  assert.equal(get(harness, '#legalAssistantSend').disabled, true);
  resolveAnswer({kind: 'ai', answer: 'Risposta didattica pronta.', sources: []});
  await pending;
  assert.deepEqual(history.children.map(message => message.dataset.role), ['user', 'assistant']);
  assert.match(textOf(history.children.at(-1)), /Risposta didattica pronta/u);
  assert.equal(history.scrollTop, history.scrollHeight);
  assert.equal(history.attributes['aria-busy'], 'false');
});

test('chat UI does not wait on a duplicate App Check initialization before calling the bounded service', async () => {
  let initializationCalled = false;
  const assistant = {
    initLegalAssistant: () => { initializationCalled = true; return new Promise(() => {}); },
    askLegalAssistant: async () => ({kind: 'ai', answer: 'استجابة الخدمة المحدودة بمهلة.', sources: []})
  };
  const harness = await createHarness(assistant);
  open(harness);
  await submit(harness, 'سؤال واجهة');

  const history = get(harness, '#legalAssistantHistory');
  assert.equal(initializationCalled, false);
  assert.deepEqual(history.children.map(message => message.dataset.role), ['user', 'assistant']);
  assert.match(textOf(history.children.at(-1)), /استجابة الخدمة المحدودة بمهلة/u);
  assert.equal(history.attributes['aria-busy'], 'false');
});

test('service failure remains visible as a concise assistant reply and does not leak network details', async () => {
  const assistant = {initLegalAssistant: async () => true, askLegalAssistant: async () => ({kind: 'unavailable', answer: 'تعذر الحصول على إجابة سحابية الآن.', sources: []})};
  const harness = await createHarness(assistant);
  open(harness);
  await submit(harness, 'ما القاعدة؟');
  const history = get(harness, '#legalAssistantHistory');
  assert.deepEqual(history.children.map(message => message.dataset.role), ['user', 'assistant']);
  assert.equal(history.children.at(-1).dataset.state, 'error');
  assert.match(textOf(history.children.at(-1)), /تعذر الحصول على إجابة سحابية/u);
  assert.doesNotMatch(history.textContent, /network details|https:\/\/example/u);
  assert.equal(get(harness, '#legalAssistantStatus').textContent, '');
});

test('Android dictation places recognized text in the editable field and never sends until the user submits', async () => {
  const questions = [];
  const assistant = {
    initLegalAssistant: async () => true,
    dictate: async () => ({status: 'recognized', text: 'اشرح لي درس الأولوية'}),
    askLegalAssistant: async question => { questions.push(question); return {kind: 'ai', answer: 'إجابة', sources: []}; }
  };
  const harness = await createHarness(assistant);
  open(harness);
  await get(harness, '#legalAssistantDictate').dispatch('click');
  assert.equal(get(harness, '#legalAssistantInput').value, 'اشرح لي درس الأولوية');
  assert.equal(get(harness, '#legalAssistantSend').disabled, false);
  assert.deepEqual(questions, []);
  assert.equal(get(harness, '#legalAssistantHistory').children.length, 0);
  await get(harness, '#legalAssistantForm').dispatch('submit', {preventDefault() {}});
  assert.deepEqual(questions, ['اشرح لي درس الأولوية']);
  assert.equal(get(harness, '#legalAssistantHistory').children[0].dataset.role, 'user');
});

test('dictation cancellation, denied microphone permission, empty result, and recognizer failure never send a message', async () => {
  for (const result of [
    {status: 'cancelled', text: ''},
    {status: 'permission-denied', text: ''},
    {status: 'empty', text: ''},
    {status: 'error', text: ''}
  ]) {
    let calls = 0;
    const assistant = {dictate: async () => result, askLegalAssistant: async () => { calls++; return {kind: 'ai', answer: 'unexpected'}; }};
    const harness = await createHarness(assistant);
    open(harness);
    get(harness, '#legalAssistantInput').value = 'نص غير مرسل';
    await get(harness, '#legalAssistantDictate').dispatch('click');
    assert.equal(get(harness, '#legalAssistantInput').value, 'نص غير مرسل');
    assert.equal(calls, 0);
    assert.equal(get(harness, '#legalAssistantHistory').children.length, 0);
    assert.equal(get(harness, '#legalAssistantSend').disabled, false);
  }
});

test('closing the dialog aborts the active question and suppresses any late response', async () => {
  let resolveAnswer;
  let capturedSignal;
  let firstAttachments;
  let secondOptions;
  let callCount = 0;
  const assistant = {
    initLegalAssistant: async () => true,
    askLegalAssistant(_question, options) {
      callCount++;
      if (callCount === 1) {
        capturedSignal = options.signal;
        firstAttachments = options.attachments;
        return new Promise(resolve => { resolveAnswer = resolve; });
      }
      secondOptions = options;
      return Promise.resolve({kind: 'ai', answer: 'إجابة نظيفة'});
    }
  };
  const harness = await createHarness(assistant);
  open(harness);
  const fileInput = get(harness, '#legalAssistantFileInput');
  fileInput.files = [{name: 'private.pdf', type: 'application/pdf', size: 10}];
  fileInput.dispatch('change');
  assert.match(get(harness, '#legalAssistantAttachmentPreview').textContent, /private\.pdf/u);
  const pending = submit(harness, 'سؤال قابل للإلغاء');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(firstAttachments.length, 1);
  get(harness, '#legalAssistantClose').dispatch('click');
  assert.equal(get(harness, '#legalAssistantDialog').open, false);
  assert.equal(capturedSignal.aborted, true);
  assert.equal(get(harness, '#legalAssistantAttachmentPreview').hidden, true);
  assert.equal(fileInput.value, '');
  resolveAnswer({kind: 'ai', answer: 'إجابة متأخرة غير مسموحة'});
  await pending;
  assert.deepEqual(get(harness, '#legalAssistantHistory').children.map(message => message.dataset.role), ['user']);
  assert.doesNotMatch(get(harness, '#legalAssistantHistory').textContent, /إجابة متأخرة/u);
  assert.equal(get(harness, '#legalAssistantHistory').attributes['aria-busy'], 'false');
  open(harness);
  await submit(harness, 'سؤال جديد بلا مرفق');
  assert.equal(Object.hasOwn(secondOptions, 'attachments'), false);
});

test('assistant button is visible only where the app enables it and dialog stays keyboard-accessible', async () => {
  const {initializeLegalAssistantUI} = await import('../src/legal-assistant-ui.mjs');
  const elements = new Map(['#legalAssistantFab', '#legalAssistantDialog', '#legalAssistantClose', '#legalAssistantForm', '#legalAssistantInput', '#legalAssistantDictate', '#legalAssistantSend', '#legalAssistantHistory'].map(key => [key, fakeElement()]));
  const ui = initializeLegalAssistantUI({documentRef: {querySelector: key => elements.get(key), createElement: tagName => Object.assign(fakeElement(), {tagName})}, assistant: {}, isAvailable: () => false});
  ui.setVisible(true);
  assert.equal(elements.get('#legalAssistantFab').hidden, true);
});


test('voice recording becomes an audio attachment and can be submitted without typed text', async () => {
  class TestFile extends Blob {
    constructor(parts, name, options) { super(parts, options); Object.defineProperty(this, 'name', {value: name}); }
  }
  class FakeMediaRecorder {
    static isTypeSupported(type) { return type.startsWith('audio/webm'); }
    constructor(stream, options) { this.stream = stream; this.mimeType = options.mimeType; this.state = 'inactive'; }
    start() { this.state = 'recording'; }
    stop() {
      if (this.state === 'inactive') return;
      this.state = 'inactive';
      this.ondataavailable?.({data: new Blob(['voice note'], {type: 'audio/webm'})});
      this.onstop?.();
    }
  }
  let stoppedTracks = 0;
  const stream = {getTracks: () => [{stop() { stoppedTracks++; }}]};
  const windowRef = {MediaRecorder: FakeMediaRecorder, File: TestFile, navigator: {mediaDevices: {getUserMedia: async () => stream}}};
  let sentAttachments = [];
  const assistant = {
    initLegalAssistant: async () => true,
    askLegalAssistant: async (_question, options) => {
      sentAttachments = options.attachments;
      return {kind: 'ai', answer: 'تم تحليل المقطع الصوتي.', sources: []};
    }
  };
  const harness = await createHarness(assistant, {}, windowRef);
  open(harness);
  const record = get(harness, '#legalAssistantRecord');
  await record.dispatch('click');
  assert.equal(record.attributes['aria-pressed'], 'true');
  assert.equal(get(harness, '#legalAssistantSend').disabled, true);
  await record.dispatch('click');
  assert.equal(record.attributes['aria-pressed'], 'false');
  assert.equal(stoppedTracks, 1);
  assert.match(get(harness, '#legalAssistantAttachmentPreview').textContent, /voice-note-.*\.webm/u);
  assert.equal(get(harness, '#legalAssistantSend').disabled, false);
  await get(harness, '#legalAssistantForm').dispatch('submit', {preventDefault() {}});
  assert.equal(sentAttachments.length, 1);
  assert.equal(sentAttachments[0].type, 'audio/webm');
  assert.match(textOf(get(harness, '#legalAssistantHistory').children.at(-1)), /تم تحليل المقطع الصوتي/u);
});

test('SpeechRecognition is used only as a fallback when Android dictation is unavailable', async () => {
  class FakeRecognition {
    start() { this.onresult({results: [[{transcript: 'اشرح الإشارة في الصورة'}]]}); }
    abort() {}
  }
  const windowRef = {SpeechRecognition: FakeRecognition};
  const assistant = {dictate: async () => ({status: 'unavailable', text: ''}), askLegalAssistant: async () => ({kind: 'ai', answer: 'إجابة', sources: []})};
  const harness = await createHarness(assistant, {}, windowRef);
  open(harness);
  await get(harness, '#legalAssistantDictate').dispatch('click');
  assert.equal(get(harness, '#legalAssistantInput').value, 'اشرح الإشارة في الصورة');
  assert.equal(get(harness, '#legalAssistantSend').disabled, false);
  assert.equal(get(harness, '#legalAssistantHistory').children.length, 0);
});

test('assistant reply speaker prefers native Arabic TTS and falls back to browser speechSynthesis', async () => {
  const nativeCalls = [];
  const assistant = {
    initLegalAssistant: async () => true,
    askLegalAssistant: async () => ({kind: 'ai', answer: 'اشرح القاعدة بالعربية.', sources: []}),
    speakArabic: async text => { nativeCalls.push(text); return true; }
  };
  const harness = await createHarness(assistant);
  open(harness);
  await submit(harness, 'ما القاعدة؟');
  const speakButton = get(harness, '#legalAssistantHistory').children.at(-1).children.at(-1);
  await speakButton.dispatch('click');
  assert.deepEqual(nativeCalls, ['اشرح القاعدة بالعربية.']);
  assert.equal(speakButton.attributes['aria-pressed'], 'false');

  const {speakText} = await import('../src/legal-assistant-ui.mjs');
  let utterance;
  const speechWindow = {
    SpeechSynthesisUtterance: class { constructor(text) { this.text = text; } },
    speechSynthesis: {cancel() {}, speak(value) { utterance = value; }}
  };
  assert.equal(speakText('إجابة عربية', speechWindow), true);
  assert.equal(utterance.lang, 'ar-EG');
  assert.equal(utterance.rate, 0.9);
});

test('speech unavailability is reported without disabling typed questions or sending', async () => {
  let nativeSpeechCalls = 0;
  const assistant = {
    initLegalAssistant: async () => true,
    askLegalAssistant: async () => ({kind: 'ai', answer: 'إجابة اختبارية.', sources: []}),
    speakArabic: async () => { nativeSpeechCalls++; return true; }
  };
  const harness = await createHarness(assistant, {}, globalThis.window, async locale => locale !== 'ar-EG');
  open(harness);
  await submit(harness, 'سؤال نصي يبقى متاحًا');
  const speakButton = get(harness, '#legalAssistantHistory').children.at(-1).children.at(-1);
  await speakButton.dispatch('click');
  assert.equal(nativeSpeechCalls, 0);
  assert.match(get(harness, '#legalAssistantStatus').textContent, /تشغيل الصوت غير متاح/u);
  assert.equal(get(harness, '#legalAssistantInput').disabled, false);
  get(harness, '#legalAssistantInput').value = 'سؤال آخر';
  get(harness, '#legalAssistantInput').dispatch('input');
  assert.equal(get(harness, '#legalAssistantSend').disabled, false);
});

test('quota strip keeps text available and shows only the remaining attachment allowance', async () => {
  const assistant = {
    getQuotaStatus: async () => ({textRemaining: null, mediaRemaining: 3}),
    initLegalAssistant: async () => true,
    askLegalAssistant: async () => ({kind: 'ai', answer: 'إجابة', sources: []})
  };
  const harness = await createHarness(assistant);
  open(harness);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(get(harness, '#legalAssistantQuota').textContent, 'الأسئلة النصية لا حد يوميًا لها داخل التطبيق؛ المرفقات المتبقية اليوم: 3');
  assert.equal(get(harness, '#legalAssistantInput').disabled, false);
  assert.equal(get(harness, '#legalAssistantSend').disabled, true);
  assert.equal(get(harness, '#legalAssistantAttach').disabled, false);

  const fileInput = get(harness, '#legalAssistantFileInput');
  fileInput.files = [{name: 'document.pdf', type: 'application/pdf', size: 128}];
  fileInput.dispatch('change');
  assert.equal(get(harness, '#legalAssistantSend').disabled, false);
  assert.equal(get(harness, '#legalAssistantInput').disabled, false);
});

test('attachment quota exhaustion explains the limit but keeps text questions enabled', async () => {
  const assistant = {getQuotaStatus: async () => ({textRemaining: null, mediaRemaining: 0})};
  const harness = await createHarness(assistant);
  open(harness);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(get(harness, '#legalAssistantQuotaNotice').hidden, false);
  assert.match(get(harness, '#legalAssistantQuotaNotice').textContent, /حد المرفقات اليومي/u);
  assert.equal(get(harness, '#legalAssistantInput').disabled, false);
  assert.equal(get(harness, '#legalAssistantSend').disabled, true);
  assert.equal(get(harness, '#legalAssistantAttach').disabled, true);
  assert.equal(get(harness, '#legalAssistantFileInput').disabled, true);
});

test('quota lookup failure keeps text available but disables media attachments with a privacy notice', async () => {
  let calls = 0;
  const assistant = {
    getQuotaStatus: async () => { throw new Error('private Firestore details'); },
    initLegalAssistant: async () => true,
    askLegalAssistant: async () => { calls++; return {kind: 'ai', answer: 'إجابة سحابية غير موثقة.', sources: []}; }
  };
  const harness = await createHarness(assistant);
  open(harness);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(get(harness, '#legalAssistantInput').disabled, false);
  assert.equal(get(harness, '#legalAssistantAttach').disabled, true);
  assert.equal(get(harness, '#legalAssistantFileInput').disabled, true);
  assert.match(get(harness, '#legalAssistantQuotaNotice').textContent, /الأسئلة النصية تظل متاحة وقد تُرسل إلى Pollinations عبر رابط الطلب/u);

  await submit(harness, 'ما الحد الأقصى للسرعة؟');
  const history = get(harness, '#legalAssistantHistory');
  assert.deepEqual(history.children.map(message => message.dataset.role), ['user', 'assistant']);
  assert.equal(history.children.at(-1).dataset.state, 'complete');
  assert.match(textOf(history.children.at(-1)), /إجابة سحابية غير موثقة/u);
  assert.equal(calls, 1);
});

test('unknown media count returned by a text answer preserves a previously verified attachment quota', async () => {
  const assistant = {
    getQuotaStatus: async () => ({mediaRemaining: 3}),
    askLegalAssistant: async () => ({kind: 'ai', answer: 'إجابة', quota: {allowed: true, tracked: false, mediaRemaining: null}})
  };
  const harness = await createHarness(assistant);
  open(harness);
  await new Promise(resolve => setImmediate(resolve));
  await submit(harness, 'اريد شرح اجزاء الطريق');
  assert.match(get(harness, '#legalAssistantQuota').textContent, /المرفقات المتبقية اليوم: 3/u);
  assert.equal(get(harness, '#legalAssistantQuotaNotice').hidden, true);
  assert.equal(get(harness, '#legalAssistantAttach').disabled, false);
});

test('unknown media count returned by a text answer cannot turn a quota error into exhaustion', async () => {
  const assistant = {
    getQuotaStatus: async () => { throw new Error('permission denied'); },
    askLegalAssistant: async () => ({kind: 'unavailable', answer: 'تعذر الحصول على إجابة', quota: {allowed: true, tracked: false, mediaRemaining: null}})
  };
  const harness = await createHarness(assistant);
  open(harness);
  await new Promise(resolve => setImmediate(resolve));
  await submit(harness, 'اريد شرح اجزاء الطريق');
  assert.match(get(harness, '#legalAssistantQuota').textContent, /تعذر التحقق من حد المرفقات/u);
  assert.match(get(harness, '#legalAssistantQuotaNotice').textContent, /تعذر التحقق من حصة المرفقات/u);
  assert.doesNotMatch(get(harness, '#legalAssistantQuotaNotice').textContent, /بلغ حد المرفقات/u);
  assert.equal(get(harness, '#legalAssistantAttach').disabled, true);
  assert.equal(get(harness, '#legalAssistantInput').disabled, false);
});

test('an actual zero attachment quota remains zero after a text response with an unknown count', async () => {
  const assistant = {
    getQuotaStatus: async () => ({mediaRemaining: 0}),
    askLegalAssistant: async () => ({kind: 'ai', answer: 'إجابة', quota: {mediaRemaining: null}})
  };
  const harness = await createHarness(assistant);
  open(harness);
  await new Promise(resolve => setImmediate(resolve));
  await submit(harness, 'سؤال نصي');
  assert.match(get(harness, '#legalAssistantQuota').textContent, /المرفقات المتبقية اليوم: 0/u);
  assert.match(get(harness, '#legalAssistantQuotaNotice').textContent, /بلغ حد المرفقات/u);
  assert.equal(get(harness, '#legalAssistantAttach').disabled, true);
});
