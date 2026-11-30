'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');

function fakeElement() {
  return {
    open: false,
    hidden: false,
    value: '',
    checked: false,
    disabled: false,
    scrollTop: 0,
    _scrollHeight: 0,
    _textContent: '',
    attributes: {},
    dataset: {},
    className: '',
    children: [],
    listeners: new Map(),
    get scrollHeight() {
      return this._scrollHeight + this.children.reduce((total, child) => total + 20 + String(child.textContent || '').length, 0);
    },
    set scrollHeight(value) { this._scrollHeight = Number(value) || 0; },
    get textContent() {
      return this._textContent + this.children.map(child => String(child.textContent || '')).join('');
    },
    set textContent(value) {
      this._textContent = String(value ?? '');
      this.children = [];
    },
    addEventListener(type, handler) {
      const handlers = this.listeners.get(type) || [];
      handlers.push(handler);
      this.listeners.set(type, handlers);
    },
    dispatch(type, event = {}) {
      let result;
      for (const handler of this.listeners.get(type) || []) result = handler(event);
      return result;
    },
    append(...children) { this.children.push(...children); },
    setAttribute(name, value) { this.attributes[name] = String(value); },
    removeAttribute(name) { delete this.attributes[name]; },
    querySelector(selector) {
      return selector === '.legal-assistant-message-text'
        ? this.children.find(child => child.className === 'legal-assistant-message-text') || null
        : null;
    },
    focus() {},
    showModal() { this.open = true; },
    close() {
      if (!this.open) return;
      this.open = false;
      this.dispatch('close');
    }
  };
}

async function createHarness(assistant) {
  const {initializeLegalAssistantUI} = await import('../src/legal-assistant-ui.mjs');
  const selectors = [
    '#legalAssistantFab', '#legalAssistantDialog', '#legalAssistantClose', '#legalAssistantForm',
    '#legalAssistantInput', '#legalAssistantLocalMode', '#legalAssistantCloudConsent', '#legalAssistantSend',
    '#legalAssistantHistory', '#legalAssistantStatus', '#legalAssistantCharacterCount'
  ];
  const elements = new Map(selectors.map(selector => [selector, fakeElement()]));
  const documentRef = {
    querySelector: selector => elements.get(selector) || null,
    createElement: tagName => Object.assign(fakeElement(), {tagName: String(tagName).toUpperCase()})
  };
  initializeLegalAssistantUI({documentRef, assistant, isAvailable: () => true});
  return {elements, documentRef};
}

function get(elements, selector) {
  return elements.get(selector);
}

function messageText(message) {
  return message.querySelector('.legal-assistant-message-text').textContent;
}

async function submit(harness, question, {mode = 'local'} = {}) {
  const input = get(harness.elements, '#legalAssistantInput');
  input.value = question;
  input.dispatch('input');
  get(harness.elements, '#legalAssistantLocalMode').checked = mode === 'local';
  get(harness.elements, '#legalAssistantCloudConsent').checked = mode === 'cloud';
  return get(harness.elements, '#legalAssistantForm').dispatch('submit', {preventDefault() {}});
}

test('opening the chat shows its method, freshness limits, and official links inside the conversation once', async () => {
  const assistant = {initLegalAssistant: async () => true, askLegalAssistant: async () => ({kind: 'not-found', answer: 'غير متاح محليًا'})};
  const harness = await createHarness(assistant);
  const {elements} = harness;
  const fab = get(elements, '#legalAssistantFab');
  fab.dispatch('click');

  const history = get(elements, '#legalAssistantHistory');
  assert.equal(history.children.length, 1);
  const intro = history.children[0];
  assert.equal(intro.dataset.role, 'assistant');
  assert.match(messageText(intro), /قاعدة محلية ثنائية اللغة محدودة/u);
  assert.match(messageText(intro), /لا يوجد بحث ويب حي/u);
  assert.match(messageText(intro), /22\/11\/2026/u);
  assert.match(messageText(intro), /24\/04\/2026/u);
  assert.match(messageText(intro), /مسودة غير موثقة/u);
  const content = intro.querySelector('.legal-assistant-message-text');
  const links = content.children.filter(child => child.tagName === 'A');
  assert.ok(links.some(link => link.href.startsWith('https://www.normattiva.it/')));
  assert.ok(links.some(link => link.href === 'https://www.gazzettaufficiale.it/sommario/codici/strada'));
  assert.ok(links.some(link => link.href === 'https://aci.gov.it/codice-della-strada/art-145/'));
  assert.ok(links.some(link => link.href === 'https://pollinations.ai/privacy'));
  assert.ok(links.some(link => link.href === 'https://pollinations.ai/terms'));
  assert.ok(links.every(link => link.rel === 'noopener noreferrer'));

  fab.dispatch('click');
  assert.equal(history.children.length, 1);
});

test('local response appears as a separate, sourced assistant bubble after the user question and scrolls into view', async () => {
  const calls = [];
  const assistant = {
    initLegalAssistant: async () => true,
    askLegalAssistant: async (question, options) => {
      calls.push({question, options});
      return {
        kind: 'answer',
        answer: 'عند التقاطعات، تُعطى الأفضلية للقادم من اليمين ما لم تدل الإشارات على خلاف ذلك.',
        sources: [{name: 'ACI — Art. 145', url: 'https://aci.gov.it/codice-della-strada/art-145/', reference: 'Art. 145, comma 2'}]
      };
    }
  };
  const harness = await createHarness(assistant);
  const {elements} = harness;
  get(elements, '#legalAssistantFab').dispatch('click');
  const submission = await submit(harness, 'اشرح درس الأولوية المرورية');
  await submission;

  const history = get(elements, '#legalAssistantHistory');
  assert.deepEqual(history.children.map(message => message.dataset.role), ['assistant', 'user', 'assistant']);
  assert.match(messageText(history.children[1]), /اشرح درس الأولوية المرورية/u);
  const answer = history.children[2];
  assert.equal(answer.dataset.state, 'complete');
  assert.ok(messageText(answer).includes('للقادم من اليمين'));
  assert.match(messageText(answer), /ACI — Art\. 145/u);
  const sourceLink = answer.querySelector('.legal-assistant-message-text').children.find(child => child.tagName === 'A');
  assert.ok(sourceLink);
  assert.equal(sourceLink.href, 'https://aci.gov.it/codice-della-strada/art-145/');
  assert.equal(sourceLink.rel, 'noopener noreferrer');
  assert.equal(calls[0].question, 'اشرح درس الأولوية المرورية');
  assert.equal(calls[0].options.mode, 'local');
  assert.equal(calls[0].options.allowCloud, false);
  assert.equal(history.scrollTop, history.scrollHeight);
  assert.equal(history.attributes['aria-busy'], 'false');
  assert.equal(get(elements, '#legalAssistantStatus').textContent, '');
});

test('cloud selection sends only the chosen question, is explicit consent, then resets to local for the next question', async () => {
  const requests = [];
  const assistant = {
    initLegalAssistant: async () => true,
    askLegalAssistant: async (question, options) => {
      requests.push({question, options});
      return options.mode === 'cloud'
        ? {kind: 'ai', answer: 'مسودة توضيحية من الخدمة السحابية.', sources: [], verified: false}
        : {kind: 'answer', answer: 'إجابة محلية مع مصدر.', sources: []};
    }
  };
  const harness = await createHarness(assistant);
  get(harness.elements, '#legalAssistantFab').dispatch('click');
  const submission = await submit(harness, 'سؤال غير موجود في القاعدة المحلية', {mode: 'cloud'});
  await submission;

  const history = get(harness.elements, '#legalAssistantHistory');
  const answer = history.children.at(-1);
  assert.equal(requests[0].question, 'سؤال غير موجود في القاعدة المحلية');
  assert.equal(requests[0].options.mode, 'cloud');
  assert.equal(requests[0].options.allowCloud, true);
  assert.equal(get(harness.elements, '#legalAssistantCloudConsent').checked, false);
  assert.equal(get(harness.elements, '#legalAssistantLocalMode').checked, true);
  assert.equal(answer.dataset.state, 'complete');
  assert.match(messageText(answer), /مسودة توضيحية/u);
  assert.match(messageText(answer), /مسودة مولّدة من خدمة خارجية/u);
  assert.equal(history.children.at(-2).dataset.role, 'user');
  assert.equal(history.attributes['aria-busy'], 'false');

  await submit(harness, 'سؤال تالٍ محلي');
  assert.equal(requests[1].options.mode, 'local');
  assert.equal(requests[1].options.allowCloud, false);
  assert.equal(history.children.at(-1).dataset.state, 'complete');
  assert.match(messageText(history.children.at(-1)), /إجابة محلية/u);
});

test('pending request keeps both messages in order, announces loading, and re-enables sending when complete', async () => {
  let resolveAnswer;
  const assistant = {
    initLegalAssistant: async () => true,
    askLegalAssistant: () => new Promise(resolve => { resolveAnswer = resolve; })
  };
  const harness = await createHarness(assistant);
  get(harness.elements, '#legalAssistantFab').dispatch('click');
  const submission = submit(harness, 'A chi spetta la precedenza?');
  await new Promise(resolve => setImmediate(resolve));

  const history = get(harness.elements, '#legalAssistantHistory');
  assert.deepEqual(history.children.map(message => message.dataset.role), ['assistant', 'user', 'assistant']);
  const pending = history.children.at(-1);
  assert.equal(pending.dataset.state, 'pending');
  assert.equal(pending.attributes['aria-busy'], 'true');
  assert.match(messageText(pending), /جارٍ البحث/u);
  assert.equal(history.attributes['aria-busy'], 'true');
  assert.equal(get(harness.elements, '#legalAssistantSend').disabled, true);
  assert.match(get(harness.elements, '#legalAssistantStatus').textContent, /Ricerca locale/u);

  const scrollBeforeAnswer = history.scrollTop;
  resolveAnswer({kind: 'answer', answer: 'Risposta locale pronta.', sources: []});
  await submission;
  assert.equal(pending.dataset.state, 'complete');
  assert.match(messageText(pending), /Risposta locale pronta/u);
  assert.equal(history.attributes['aria-busy'], 'false');
  assert.equal(history.scrollTop, history.scrollHeight);
  assert.ok(history.scrollTop > scrollBeforeAnswer);
  get(harness.elements, '#legalAssistantInput').value = 'Seconda domanda';
  get(harness.elements, '#legalAssistantInput').dispatch('input');
  assert.equal(get(harness.elements, '#legalAssistantSend').disabled, false);
});

test('request failure is rendered visibly inside the assistant conversation, not only in status text', async () => {
  const assistant = {
    initLegalAssistant: async () => true,
    askLegalAssistant: async () => { throw new Error('network details must not be exposed'); }
  };
  const harness = await createHarness(assistant);
  get(harness.elements, '#legalAssistantFab').dispatch('click');
  const submission = await submit(harness, 'ما موعد الامتحان؟');
  await submission;

  const history = get(harness.elements, '#legalAssistantHistory');
  const error = history.children.at(-1);
  assert.equal(error.dataset.state, 'error');
  assert.match(messageText(error), /تعذر الحصول على إجابة الآن/u);
  assert.doesNotMatch(messageText(error), /network details/u);
  assert.equal(history.attributes['aria-busy'], 'false');
  assert.equal(get(harness.elements, '#legalAssistantStatus').textContent, '');
});

test('closing chat aborts its pending request and suppresses a late answer', async () => {
  let resolveAnswer;
  let capturedQuestion;
  let capturedSignal;
  const assistant = {
    initLegalAssistant: async () => true,
    askLegalAssistant(question, options) {
      capturedQuestion = question;
      capturedSignal = options.signal;
      return new Promise(resolve => { resolveAnswer = resolve; });
    }
  };
  const harness = await createHarness(assistant);
  const {elements} = harness;
  const dialog = get(elements, '#legalAssistantDialog');
  get(elements, '#legalAssistantFab').dispatch('click');
  const submission = submit(harness, 'Domanda didattica non coperta?', {mode: 'cloud'});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(capturedQuestion, 'Domanda didattica non coperta?');
  assert.equal(get(elements, '#legalAssistantCloudConsent').checked, false);
  const history = get(elements, '#legalAssistantHistory');
  const pendingMessage = history.children.at(-1);
  const pendingText = messageText(pendingMessage);
  const childrenBeforeClose = history.children.length;

  get(elements, '#legalAssistantClose').dispatch('click');
  assert.equal(dialog.open, false);
  assert.equal(get(elements, '#legalAssistantCloudConsent').checked, false);
  if (capturedSignal) assert.equal(capturedSignal.aborted, true);
  assert.equal(pendingMessage.dataset.state, 'cancelled');
  assert.match(messageText(pendingMessage), /Richiesta annullata/u);
  resolveAnswer({kind: 'ai', answer: 'late answer'});
  await submission;

  assert.equal(history.children.length, childrenBeforeClose);
  assert.notEqual(messageText(pendingMessage), pendingText);
  assert.doesNotMatch(messageText(pendingMessage), /late answer/u);
  assert.equal(history.attributes['aria-busy'], 'false');
});

test('dialog markup keeps a compact one-row mode selector and a flexible scroll region for chat', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'src/legal-assistant.css'), 'utf8');
  assert.doesNotMatch(html, /legal-assistant-disclaimer/u);
  assert.match(html, /<fieldset class="legal-assistant-mode-switch"[\s\S]*?id="legalAssistantLocalMode" type="radio"[\s\S]*?id="legalAssistantCloudConsent" type="radio"[\s\S]*?<\/fieldset>/u);
  assert.ok(html.indexOf('id="legalAssistantTitle"') < html.indexOf('id="legalAssistantHistory"'));
  assert.ok(html.indexOf('id="legalAssistantHistory"') < html.indexOf('id="legalAssistantStatus"'));
  assert.match(html, /id="legalAssistantStatus" class="legal-assistant-status sr-only"/u);
  assert.match(html, /class="sr-only" for="legalAssistantInput"/u);
  assert.match(css, /\.sr-only\s*\{[^}]*position:\s*absolute/su);
  assert.match(css, /\.legal-assistant-panel\s*\{[^}]*grid-template-rows:\s*auto minmax\(0, 1fr\) auto auto/su);
  assert.match(css, /\.legal-assistant-mode-switch\s*\{[^}]*grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/su);
  assert.match(css, /\.legal-assistant-history\s*\{[^}]*overflow-y:\s*auto/su);
  assert.match(css, /\.legal-assistant-message\s*\{[^}]*flex:\s*0 0 auto/su);
});
