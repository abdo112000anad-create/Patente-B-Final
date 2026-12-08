'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

function fakeElement() {
  return {
    open: false, hidden: false, value: '', disabled: false, scrollTop: 0,
    attributes: {}, dataset: {}, className: '', children: [], listeners: new Map(), _text: '',
    classList: {toggle() {}},
    get scrollHeight() { return this.children.length * 30 + this.textContent.length; },
    get textContent() { return this._text + this.children.map(child => String(child.textContent || '')).join(''); },
    set textContent(value) { this._text = String(value ?? ''); this.children = []; },
    addEventListener(type, handler) { const handlers = this.listeners.get(type) || []; handlers.push(handler); this.listeners.set(type, handlers); },
    dispatch(type, event = {}) { let result; for (const handler of this.listeners.get(type) || []) result = handler(event); return result; },
    append(...children) { this.children.push(...children); },
    setAttribute(name, value) { this.attributes[name] = String(value); },
    focus() {}, showModal() { this.open = true; }, close() { this.open = false; this.dispatch('close'); },
    querySelector(selector) { return this.children.find(child => child.className === selector.slice(1)) || null; }
  };
}

async function createHarness(assistant) {
  const {initializeLegalAssistantUI} = await import('../src/legal-assistant-ui.mjs');
  const selectors = ['#legalAssistantFab', '#legalAssistantDialog', '#legalAssistantClose', '#legalAssistantForm', '#legalAssistantInput', '#legalAssistantSend', '#legalAssistantHistory', '#legalAssistantStatus'];
  const elements = new Map(selectors.map(selector => [selector, fakeElement()]));
  const documentRef = {querySelector: selector => elements.get(selector) || null, createElement: tagName => Object.assign(fakeElement(), {tagName: String(tagName).toUpperCase()})};
  initializeLegalAssistantUI({documentRef, assistant, isAvailable: () => true});
  return {elements};
}

const get = (harness, selector) => harness.elements.get(selector);

async function submit(harness, question) {
  const input = get(harness, '#legalAssistantInput');
  input.value = question;
  input.dispatch('input');
  return get(harness, '#legalAssistantForm').dispatch('submit', {preventDefault() {}});
}

test('local assistant interface shows the offline privacy notice and only text controls', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /id="legalAssistantDataFlowDisclosure"[\s\S]*?تُطابق الأسئلة دون اتصال مع 36 سجلًا قانونيًا/u);
  assert.match(html, /لا يُستدعى أي مساعد ذكي بعيد/u);
  assert.match(html, /id="legalAssistantInput"/u);
  assert.match(html, /id="legalAssistantSend"/u);
  for (const id of ['legalAssistantAttach', 'legalAssistantFileInput', 'legalAssistantRecord', 'legalAssistantDictate', 'legalAssistantQuota']) assert.doesNotMatch(html, new RegExp(`id="${id}"`, 'u'));
});

test('submitting a text question displays the matching local answer and bundled official links', async () => {
  const {createLegalAssistantService} = await import('../src/legal-assistant.mjs');
  const harness = await createHarness(createLegalAssistantService());
  get(harness, '#legalAssistantFab').dispatch('click');
  await submit(harness, 'ما الحد الأقصى للسرعة على الطريق السريع؟');
  const history = get(harness, '#legalAssistantHistory');
  assert.deepEqual(history.children.map(message => message.dataset.role), ['user', 'assistant']);
  assert.match(history.children[0].textContent, /ما الحد الأقصى للسرعة/u);
  assert.match(history.children[1].textContent, /قاعدة محلية محدودة/u);
  assert.equal(history.children[1].dataset.state, 'complete');
  const links = history.children[1].querySelector('.legal-assistant-message-text').children.filter(child => child.tagName === 'A');
  assert.ok(links.length > 0);
  assert.ok(links.every(link => link.rel === 'noopener noreferrer' && /^https:\/\//u.test(link.href)));
  assert.equal(history.attributes['aria-busy'], 'false');
});

test('unmatched local question displays the exact fallback and creates no source links', async () => {
  const {createLegalAssistantService, OUT_OF_SCOPE_MESSAGE} = await import('../src/legal-assistant.mjs');
  const harness = await createHarness(createLegalAssistantService());
  get(harness, '#legalAssistantFab').dispatch('click');
  await submit(harness, 'كم سعر سيارة مستعملة؟');
  const answer = get(harness, '#legalAssistantHistory').children.at(-1);
  assert.equal(answer.textContent, OUT_OF_SCOPE_MESSAGE);
  assert.equal(answer.dataset.state, 'notice');
  assert.equal(answer.querySelector('.legal-assistant-message-text').children.length, 0);
});
