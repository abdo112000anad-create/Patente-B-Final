'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const exists = file => fs.existsSync(path.join(root, file));

test('AdMob and UMP dependencies, manifest metadata, and native plugin are absent', () => {
  const gradle = read('android/app/build.gradle');
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  const nativeFiles = [
    'android/app/src/main/java/it/patenteb/sideload/v29/MainActivity.java',
    'native/android/src/main/java/it/patenteb/sideload/v29/MainActivity.java'
  ];
  assert.doesNotMatch(gradle, /play-services-ads|user-messaging-platform|com\.google\.android\.ump/u);
  assert.doesNotMatch(manifest, /MobileAdsInitProvider|com\.google\.android\.gms\.ads\.APPLICATION_ID|AD_ID|AD_SERVICES/u);
  assert.equal(exists('android/app/src/main/java/it/patenteb/sideload/v29/RewardedAdsPlugin.java'), false);
  assert.equal(exists('native/android/src/main/java/it/patenteb/sideload/v29/RewardedAdsPlugin.java'), false);
  assert.equal(exists('src/ads-release-policy.mjs'), false);
  assert.equal(exists('src/lesson-access.mjs'), false);
  for (const file of nativeFiles) assert.doesNotMatch(read(file), /RewardedAdsPlugin|registerPlugin\(['"]RewardedAds/u);
});

test('app source has no ad/consent bridge or ad-gated lesson controls', () => {
  const app = read('src/app.js');
  const html = read('index.html');
  const css = `${read('src/rebuild.css')}\n${read('src/v57-learning-path.css')}`;
  for (const token of ['NativeRewardedAds', 'ensureLessonAccess', 'getLessonAccess', 'grantRewardedUnlock', 'updateAdConsentAtStartup', 'showExamInterstitial']) {
    assert.equal(app.includes(token), false, `unexpected source reference: ${token}`);
  }
  assert.doesNotMatch(html, /privacyOptionsButton|lessonUnlockDialog|watchRewardedLesson/u);
  assert.doesNotMatch(css, /privacyOptionsButton|lessonUnlockDialog|watchRewardedLesson|is-locked/u);
});

test('all lessons are directly openable from the complete course and review paths', () => {
  const app = read('src/app.js');
  const homeStart = app.indexOf('function homePage(){');
  const homeEnd = app.indexOf('function quickCheckDate(', homeStart);
  assert.ok(homeStart >= 0 && homeEnd > homeStart);
  const home = app.slice(homeStart, homeEnd);
  assert.match(home, /const path=all\.map\(/u);
  assert.match(home, /data-open-lesson=/u);
  assert.doesNotMatch(home, /is-locked|Bloccata|مقفل|annuncio/u);
  assert.match(app, /function openLesson\(moduleId,index\)\{currentLessonId=/u);
  assert.doesNotMatch(app, /ensureLessonAccess|getLessonAccess|grantRewardedUnlock/u);
  assert.match(app, /function startLessonReview\(key\)\{\s*const item=findLesson\(key\);/u);
});
