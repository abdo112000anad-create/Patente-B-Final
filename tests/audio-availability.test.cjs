'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

async function loadChecker() {
  return import('../src/audio-availability.mjs');
}

test('browser TTS waits for asynchronously loaded voices and restores the previous fallback handler', async () => {
  const {checkAudioAvailability} = await loadChecker();
  let voices = [];
  let previousCalls = 0;
  const previousHandler = () => { previousCalls++; };
  const speechSynthesis = {
    onvoiceschanged: previousHandler,
    getVoices: () => voices
  };
  const pending = checkAudioAvailability({locale: 'ar-EG', speechSynthesis, browserTimeoutMs: 100});
  const installedHandler = speechSynthesis.onvoiceschanged;
  assert.notEqual(installedHandler, previousHandler);
  voices = [{lang: 'ar-EG'}];
  installedHandler({type: 'voiceschanged'});
  assert.equal(await pending, true);
  assert.equal(previousCalls, 1);
  assert.equal(speechSynthesis.onvoiceschanged, previousHandler);
});

test('browser TTS timeout restores the prior handler and reports unavailable', async () => {
  const {checkAudioAvailability} = await loadChecker();
  const previousHandler = () => {};
  const speechSynthesis = {onvoiceschanged: previousHandler, getVoices: () => []};
  assert.equal(await checkAudioAvailability({locale: 'it-IT', speechSynthesis, browserTimeoutMs: 5}), false);
  assert.equal(speechSynthesis.onvoiceschanged, previousHandler);
});

test('Android native TTS readiness is checked asynchronously before use', async () => {
  const {checkAudioAvailability} = await loadChecker();
  let initializeCalls = 0;
  const nativeTts = {initialize: async ({locale}) => { initializeCalls++; return {ready: true, languageAvailable: locale === 'it-IT'}; }};
  assert.equal(await checkAudioAvailability({locale: 'it-IT', nativeTts, isAndroidNative: () => true, speechSynthesis: null}), true);
  assert.equal(initializeCalls, 1);
  assert.equal(await checkAudioAvailability({locale: 'ar-EG', nativeTts, isAndroidNative: () => true, speechSynthesis: null}), false);
});

test('a matching browser voice remains a fallback when Android native TTS lacks the requested language', async () => {
  const {checkAudioAvailability} = await loadChecker();
  const nativeTts = {initialize: async () => ({ready: true, languageAvailable: false})};
  const speechSynthesis = {getVoices: () => [{lang: 'ar-SA'}]};
  assert.equal(await checkAudioAvailability({locale: 'ar-EG', nativeTts, isAndroidNative: () => true, speechSynthesis}), true);
});
