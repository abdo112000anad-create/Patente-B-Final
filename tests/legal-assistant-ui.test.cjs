'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

function fakeElement() {
  return {
    open: false,
    hidden: false,
    value: '',
    checked: false,
    disabled: false,
    scrollHeight: 0,
    scrollTop: 0,
    textContent: '',
    dataset: {},
    children: [],
    listeners: new Map(),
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

test('closing chat aborts its pending request and suppresses a late answer', async () => {
  const {initializeLegalAssistantUI} = await import('../src/legal-assistant-ui.mjs');
  const selectors = [
    '#legalAssistantFab', '#legalAssistantDialog', '#legalAssistantClose', '#legalAssistantForm',
    '#legalAssistantInput', '#legalAssistantCloudConsent', '#legalAssistantSend',
    '#legalAssistantHistory', '#legalAssistantStatus', '#legalAssistantCharacterCount'
  ];
  const elements = new Map(selectors.map(selector => [selector, fakeElement()]));
  const documentRef = {
    querySelector: selector => elements.get(selector) || null,
    createElement: () => fakeElement()
  };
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
  initializeLegalAssistantUI({
    documentRef,
    assistant,
    isAvailable: () => true,
    setTimeoutImpl: callback => { callback(); return 0; }
  });

  const fab = elements.get('#legalAssistantFab');
  const dialog = elements.get('#legalAssistantDialog');
  const closeButton = elements.get('#legalAssistantClose');
  const form = elements.get('#legalAssistantForm');
  const input = elements.get('#legalAssistantInput');
  const consent = elements.get('#legalAssistantCloudConsent');
  const history = elements.get('#legalAssistantHistory');
  fab.dispatch('click');
  assert.equal(dialog.open, true);
  input.value = 'Domanda didattica non coperta?';
  input.dispatch('input');
  consent.checked = true;
  const submission = form.dispatch('submit', {preventDefault() {}});
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(capturedQuestion, 'Domanda didattica non coperta?');
  assert.equal(consent.checked, false);
  const pendingMessage = history.children.at(-1);
  const pendingText = pendingMessage.querySelector('.legal-assistant-message-text');
  const childrenBeforeClose = history.children.length;

  closeButton.dispatch('click');
  assert.equal(dialog.open, false);
  assert.equal(consent.checked, false);
  if (capturedSignal) assert.equal(capturedSignal.aborted, true);
  resolveAnswer({kind: 'ai', answer: 'late answer'});
  await submission;

  assert.equal(history.children.length, childrenBeforeClose);
  assert.equal(pendingText.textContent, 'جارٍ البحث… · Ricerca…');
  assert.doesNotMatch(pendingText.children.map(child => child.textContent).join(' '), /late answer/u);
});
