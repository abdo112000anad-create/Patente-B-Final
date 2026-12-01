'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const index = read('index.html');
const playerCss = read('src/v50-contrast.css');
const app = read('src/app.js');
const lessonVisuals = read('src/lesson-animation.mjs');

function rgb(token) {
  const value = token.toLowerCase();
  if (value === 'white') return [255, 255, 255];
  if (value.startsWith('#')) {
    let hex = value.slice(1);
    if ([3, 4].includes(hex.length)) hex = [...hex.slice(0, 3)].map(x => x + x).join('');
    if (![6, 8].includes(hex.length)) return null;
    return [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
  }
  if (value.startsWith('rgb')) {
    const n = value.match(/\d+(?:\.\d+)?/g);
    return n && n.length >= 3 ? n.slice(0, 3).map(Number) : null;
  }
  return null;
}
function isDisallowed(token) {
  const c = rgb(token);
  if (!c) return token.toLowerCase() === 'white';
  const [r, g, b] = c.map(x => x / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
  const lightness = (max + min) / 2;
  let hue = 0, saturation = 0;
  if (delta) {
    saturation = delta / (1 - Math.abs(2 * lightness - 1));
    if (max === r) hue = 60 * (((g - b) / delta) % 6);
    else if (max === g) hue = 60 * ((b - r) / delta + 2);
    else hue = 60 * ((r - g) / delta + 4);
    if (hue < 0) hue += 360;
  }
  const nearWhite = Math.min(...c) >= 244 && Math.max(...c) - Math.min(...c) <= 30;
  const yellow = hue >= 34 && hue <= 74 && saturation >= .18;
  return nearWhite || yellow;
}

test('v86 identity is consistent across the PWA and Android package', () => {
  assert.match(index, /data-app-version="86"/);
  assert.match(read('package.json'), /"version": "86\.0\.0"/);
  assert.match(read('package-lock.json'), /"version": "86\.0\.0"/);
  assert.match(read('android/app/build.gradle'), /versionCode 86/);
  assert.match(read('android/app/build.gradle'), /versionName "86\.0\.0"/);
  assert.match(read('android/app/build.gradle'), /applicationId "it\.patenteb\.sideload\.v29"/);
  assert.match(read('android/app/build.gradle'), /System\.getenv\('PATENTE_DEBUG_STORE_PASSWORD'\)/);
  assert.match(read('android/app/build.gradle'), /System\.getenv\('PATENTE_DEBUG_KEY_ALIAS'\)/);
  assert.match(read('android/app/build.gradle'), /System\.getenv\('PATENTE_DEBUG_KEY_PASSWORD'\)/);
  assert.match(read('public/sw.js'), /patente-ar-v86-native-tts-1/);
});

test('v53 applies the same legible dark palette in every theme preference', () => {
  const dark = read('src/v52-dark-overhaul.css');
  assert.match(index, /v52-dark-overhaul\.css\?v=55/);
  assert.match(dark, /color-scheme:\s*dark/u);
  assert.match(dark, /background-color:\s*#0b171d\s*!important/u);
  assert.match(dark, /\.feedback\.good/u);
  assert.match(dark, /\.feedback\.bad/u);
});

test('audio controls keep labelled play and stop actions, reserve space, and contain status text', () => {
  const safetyCss = read('src/v64-ui-fixes.css');
  assert.match(index, /class="speech-rate-value" aria-label="سرعة الصوت الإيطالي">0\.8×/);
  assert.match(index, /class="speech-rate-language" aria-hidden="true">سرعة<\/span>/);
  assert.match(index, /id="speechToggle"[^>]*aria-label="تشغيل الصوت"/u);
  assert.match(index, /id="speechStop"[^>]*aria-label="إيقاف الصوت"/u);
  assert.match(read('src/v57-learning-path.css'), /\.speech-rate-value\s*\{[^}]*font-weight:\s*800/s);
  assert.match(safetyCss, /\.speech-playback-bar:not\(\[hidden\]\)\s*\{[^}]*height:\s*auto\s*!important/s);
  assert.match(safetyCss, /flex-wrap:\s*wrap\s*!important/u);
  assert.match(safetyCss, /\.speech-playback-notice:not\(\[hidden\]\)\s*\{[^}]*position:\s*static\s*!important/s);
  assert.match(safetyCss, /--speech-player-clearance:\s*160px/u);
  assert.match(playerCss, /inset-block-end:\s*calc\(var\(--v50-mobile-nav-clearance\) \+ 12px\)/);
  assert.match(safetyCss, /body\.audio-player-open #main\s*\{[^}]*var\(--speech-player-clearance\)/s);
  assert.match(playerCss, /--v50-mobile-nav-clearance:\s*calc\(66px \+ max\(7px, env\(safe-area-inset-bottom\)\)\)/);
  assert.match(app, /classList\.toggle\('audio-player-open',active\)/);
  assert.match(playerCss, /@media \(max-width: 760px\) and \(max-height: 560px\)/);
});

test('only the five existing bottom navigation tabs remain and loading skeleton preview is removed', () => {
  const nav = index.match(/<nav class="mobile-nav"[\s\S]*?<\/nav>/)?.[0] || '';
  assert.equal((nav.match(/<button\b/g) || []).length, 5);
  assert.doesNotMatch(index, /v29-loading-preview/);
});

test('welcome loading keeps only a concise accessible status and spinner', () => {
  const loader = index.match(/<div class="loading-state welcome-loading"[\s\S]*?<\/div>/)?.[0] || '';
  assert.ok(loader);
  assert.match(loader, /جارٍ تحميل محتوى التطبيق/u);
  assert.match(loader, /class="spinner" aria-hidden="true"/u);
  assert.doesNotMatch(loader, /welcome-icon|welcome-title|welcome-eyebrow|Lezioni, quiz|Impara le regole|<img|PATENTE B/u);
  assert.doesNotMatch(loader, /<div\s*<\/div>/u);
});

test('vertical learning path and lesson scenes remain accessible', () => {
  const home = app.slice(app.indexOf('function homePage(){'), app.indexOf('function lessonDetailPage('));
  assert.match(home, /<ol class="lesson-path">/u);
  assert.match(home, /<button class="lesson-path-step"[^>]*aria-current=/u);
  assert.match(home, /class="lesson-path-marker" aria-hidden="true"/u);
  assert.match(lessonVisuals, /\$\{sceneSvg\(type\)\}/);
  assert.match(lessonVisuals, /aria-label="\$\{escapeHtml\(sceneDescription\)\}"/);
  assert.doesNotMatch(lessonVisuals, /3D animation is not available|رسوم ثلاثية الأبعاد بعد إنشائها/);
});

test('linked app styles and lesson illustrations contain no near-white or yellow surface colors', () => {
  const hrefs = [...index.matchAll(/<link rel="stylesheet" href="\/([^"?]+\.css)/g)].map(m => m[1]);
  const files = [...new Set([...hrefs, 'src/lesson-animation.mjs'])];
  const tokenPattern = /#[0-9a-f]{3,8}\b|(?<![\w-])white(?![\w-])|rgba?\([^)]*\)/gi;
  const violations = [];
  for (const file of files) {
    const content = read(file);
    for (const match of content.matchAll(tokenPattern)) {
      const boundary = Math.max(content.lastIndexOf(';', match.index), content.lastIndexOf('{', match.index), content.lastIndexOf('}', match.index));
      const declaration = content.slice(boundary + 1, match.index);
      const rgbColor = rgb(match[0]);
      const nearWhiteText = file.endsWith('.css') && /^\s*color\s*:\s*$/i.test(declaration) && rgbColor && Math.min(...rgbColor) >= 244 && Math.max(...rgbColor) - Math.min(...rgbColor) <= 30;
      if (isDisallowed(match[0]) && !nearWhiteText) violations.push(`${file}: ${match[0]}`);
    }
  }
  assert.deepEqual(violations, []);
});

test('v51 excludes all bundled speech models and native local TTS dependencies', () => {
  assert.equal(fs.existsSync(path.join(root, 'android/app/src/piperAlpha')), false);
  assert.equal(fs.existsSync(path.join(root, 'android/app/src/main/assets/piper')), false);
  const source = [
    read('android/app/build.gradle'),
    read('android/app/src/main/AndroidManifest.xml'),
    read('android/app/src/main/java/it/patenteb/sideload/v29/MainActivity.java'),
    read('src/app.js'),
    read('src/speech.mjs'),
  ].join('\n');
  assert.doesNotMatch(source, /Piper|piperAlpha|sherpa-onnx|piper-phonemize|ONNX/u);
});

test('Italian TTS controls are rendered only on lesson-detail pages', () => {
  const lessonStart = app.indexOf('function lessonDetailPage(');
  const lessonEnd = app.indexOf('function reviewIndexPage(', lessonStart);
  assert.ok(lessonStart >= 0 && lessonEnd > lessonStart);
  const lessonTemplate = app.slice(lessonStart, lessonEnd);
  assert.match(lessonTemplate, /data-lesson-italian-audio="true"/u);
  assert.match(lessonTemplate, /data-lesson-tts-text=/u);
  assert.doesNotMatch(app, /data-tts-locale|data-tts-text|questionAudio|glossary-audio|Ascolta la domanda|Ascolta la risposta e la spiegazione|Tap the audio button|اضغط زر الصوت/u);
  const ttsButtons = [...app.matchAll(/<button\b[^>]*data-lesson-italian-audio="true"/gu)];
  assert.equal(ttsButtons.length, 1);
  assert.ok(ttsButtons[0].index >= lessonStart && ttsButtons[0].index < lessonEnd);
  assert.match(app, /lessonItalianAudio\.dataset\.lessonTtsText\|\|''/u);
  assert.doesNotMatch(app, /const tts=event\.target\.closest\('\[data-tts-locale\]'/u);
});
