'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

function extractBracedBody(source, marker) {
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, `missing source marker: ${marker}`);
  const opening = source.indexOf('{', start);
  assert.notEqual(opening, -1, `missing body for: ${marker}`);
  let depth = 0;
  for (let index = opening; index < source.length; index++) {
    if (source[index] === '{') depth++;
    if (source[index] === '}' && --depth === 0) return source.slice(opening + 1, index);
  }
  assert.fail(`unclosed body for: ${marker}`);
}

test('v86 blocks every JavaScript ad/UMP action before invoking the native plugin', async () => {
  const {ADS_ENABLED_FOR_THIS_RELEASE, runAdsActionForRelease} = await import('../src/ads-release-policy.mjs');
  assert.equal(ADS_ENABLED_FOR_THIS_RELEASE, false);
  let calls = 0;
  const disabledValues = await Promise.all([
    runAdsActionForRelease(() => { calls++; return 'consent'; }),
    runAdsActionForRelease(() => { calls++; return 'privacy'; }),
    runAdsActionForRelease(() => { calls++; return 'rewarded'; }),
    runAdsActionForRelease(() => { calls++; return 'interstitial'; })
  ]);
  assert.deepEqual(disabledValues, [null, null, null, null]);
  assert.equal(calls, 0, 'disabled ad actions must not call the native bridge');

  const app = read('src/app.js');
  for (const [name, nativeCall] of [
    ['attemptRewardedLessonUnlock', 'NativeRewardedAds.showRewarded'],
    ['updateAdConsentAtStartup', 'NativeRewardedAds.updateConsent'],
    ['openPrivacyOptions', 'NativeRewardedAds.showPrivacyOptions'],
    ['showExamInterstitial', 'NativeRewardedAds.showInterstitial']
  ]) {
    const body = extractBracedBody(app, `function ${name}(`);
    const disabledGuard = body.indexOf('!ADS_ENABLED_FOR_THIS_RELEASE');
    const bridgeCall = body.indexOf(nativeCall);
    assert.ok(disabledGuard >= 0, `${name} must use the release gate`);
    assert.ok(bridgeCall < 0 || disabledGuard < bridgeCall, `${name} must guard the bridge call first`);
  }
  assert.match(app, /button\.hidden=!ADS_ENABLED_FOR_THIS_RELEASE/u);
  assert.match(app, /button\.hidden=!ADS_ENABLED_FOR_THIS_RELEASE\|\|!Capacitor/u);
});

test('native AdMob/UMP bridge rejects requests before consent, initialization, loading, or display', () => {
  const java = read('android/app/src/main/java/it/patenteb/sideload/v29/RewardedAdsPlugin.java');
  assert.match(java, /private static final boolean ADS_ENABLED_FOR_THIS_RELEASE = false/u);
  for (const [name, downstreamAction] of [
    ['updateConsent', 'requestConsent('],
    ['showPrivacyOptions', 'showPrivacyOptionsForm('],
    ['showRewarded', 'prepareAndLoad('],
    ['showInterstitial', 'prepareAndLoadInterstitial(']
  ]) {
    const body = extractBracedBody(java, `public void ${name}(`);
    const gate = body.indexOf('!ADS_ENABLED_FOR_THIS_RELEASE');
    const action = body.indexOf(downstreamAction);
    assert.ok(gate >= 0, `${name} must be disabled in this release`);
    assert.ok(action < 0 || gate < action, `${name} must return before ${downstreamAction}`);
  }
});

test('AdMob sources and dependency remain intact for future release activation; automatic initializer is removed only by manifest merge', () => {
  const java = read('android/app/src/main/java/it/patenteb/sideload/v29/RewardedAdsPlugin.java');
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  const gradle = read('android/app/build.gradle');
  const activity = read('android/app/src/main/java/it/patenteb/sideload/v29/MainActivity.java');
  assert.match(java, /MobileAds\.initialize/u);
  assert.match(java, /RewardedAd\.load/u);
  assert.match(java, /InterstitialAd\.load/u);
  assert.match(java, /ad\.show\(activity/u);
  assert.match(gradle, /play-services-ads:25\.5\.0/u);
  assert.match(manifest, /com\.google\.android\.gms\.ads\.APPLICATION_ID/u);
  assert.match(manifest, /MobileAdsInitProvider" tools:node="remove"/u);
  assert.match(activity, /registerPlugin\(RewardedAdsPlugin\.class\)/u);
});
