'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

test('offline 24728 warning survives session-state reload', async () => {
  const bank = JSON.parse(fs.readFileSync(path.join(root, 'data/questions.json'), 'utf8'));
  const record = bank.questions.find(question => question.id === 24728);
  assert.ok(record, 'question 24728 comes from the checked-in question bank');

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError('offline: fetch rejected'); };
  try {
    await assert.rejects(globalThis.fetch('/data/questions.json'), /offline: fetch rejected/u);
    const {questionFigureMarkup} = await import(path.join(root, 'src/question-figures.mjs'));
    const {restoreActiveQuiz} = await import(path.join(root, 'src/session-recovery.mjs'));
    const warning = /الصورة غير متوفرة محلياً\. يرجى الرجوع إلى صفحة 558 من PDF الوزارة\./u;
    const beforeReload = questionFigureMarkup(record);
    assert.match(beforeReload, warning, 'real question-figure UI markup shows the official-PDF warning offline');

    const storage = new Map();
    storage.set('activeQuiz', JSON.stringify({
      mode: 'single', questionIds: [record.id], answers: [null], index: 0,
      remaining: 1200, timerMinutes: 20, savedAt: 1
    }));
    const savedState = JSON.parse(storage.get('activeQuiz'));
    const restored = restoreActiveQuiz(savedState, {questions: new Map([[record.id, record]])});
    assert.ok(restored, 'the application session-recovery module restores the saved single-question state');
    const afterReload = questionFigureMarkup(restored.questions[restored.index]);
    assert.match(afterReload, warning, 'the real UI warning remains after reloading state from mock localStorage');
  } finally {
    if (originalFetch === undefined) delete globalThis.fetch;
    else globalThis.fetch = originalFetch;
  }
});
