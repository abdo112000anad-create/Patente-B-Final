function hasMatchingVoice(speechSynthesis, locale) {
  try {
    const language = String(locale || '').toLowerCase().split('-')[0];
    if (!language || typeof speechSynthesis?.getVoices !== 'function') return false;
    return speechSynthesis.getVoices().some(voice =>
      String(voice?.lang || '').toLowerCase().split('-')[0] === language
    );
  } catch {
    return false;
  }
}

function waitForBrowserVoice(speechSynthesis, locale, timeoutMs) {
  if (!speechSynthesis || typeof speechSynthesis.getVoices !== 'function') return Promise.resolve(false);
  if (hasMatchingVoice(speechSynthesis, locale)) return Promise.resolve(true);
  const timeout = Math.max(0, Number(timeoutMs) || 0);
  if (!timeout) return Promise.resolve(false);

  return new Promise(resolve => {
    let settled = false;
    let timer;
    let previousHandler = null;
    let installedHandler = null;
    const cleanup = () => {
      if (timer) clearTimeout(timer);
      if (typeof speechSynthesis.removeEventListener === 'function') {
        speechSynthesis.removeEventListener('voiceschanged', onVoicesChanged);
      } else if (speechSynthesis.onvoiceschanged === installedHandler) {
        speechSynthesis.onvoiceschanged = previousHandler || null;
      }
    };
    const finish = result => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(Boolean(result));
    };
    const onVoicesChanged = () => {
      if (hasMatchingVoice(speechSynthesis, locale)) finish(true);
    };
    if (typeof speechSynthesis.addEventListener === 'function') {
      speechSynthesis.addEventListener('voiceschanged', onVoicesChanged);
    } else {
      previousHandler = speechSynthesis.onvoiceschanged;
      installedHandler = event => {
        try { previousHandler?.call(speechSynthesis, event); } catch {}
        onVoicesChanged();
      };
      speechSynthesis.onvoiceschanged = installedHandler;
    }
    timer = setTimeout(() => finish(hasMatchingVoice(speechSynthesis, locale)), timeout);
    // Some browsers populate the voice list between the initial read and listener registration.
    onVoicesChanged();
  });
}

function withTimeout(promise, timeoutMs) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('audio-availability-timeout')), Math.max(1, Number(timeoutMs) || 1));
  });
  return Promise.race([Promise.resolve(promise), timeout]).finally(() => clearTimeout(timer));
}

export async function checkAudioAvailability({
  locale = 'it-IT',
  nativeTts = null,
  isAndroidNative = () => false,
  speechSynthesis = globalThis.speechSynthesis,
  nativeTimeoutMs = 6_000,
  browserTimeoutMs = 1_500
} = {}) {
  const requestedLocale = String(locale || '').trim();
  if (!requestedLocale) return false;
  try {
    if (typeof isAndroidNative === 'function' && isAndroidNative() && typeof nativeTts?.initialize === 'function') {
      try {
        const result = await withTimeout(
          Promise.resolve().then(() => nativeTts.initialize({locale: requestedLocale})),
          nativeTimeoutMs
        );
        if (result?.ready === true && result?.languageAvailable !== false) return true;
      } catch {
        // Android's system engine may be absent or lack this locale; try a matching browser voice next.
      }
    }
    return await waitForBrowserVoice(speechSynthesis, requestedLocale, browserTimeoutMs);
  } catch {
    return false;
  }
}
