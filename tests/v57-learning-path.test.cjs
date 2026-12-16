'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const json = file => JSON.parse(read(file));
const sha256 = file => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex');

const DAY = 86_400_000;

test('v62 contains exactly 55 ordered lesson records with the eight required fields', () => {
  const course = json('data/lessons-v2.json');
  const serviceWorker = read('public/sw.js');
  assert.equal(course.schema_version, 4);
  assert.equal(course.modules.length, 11);
  assert.match(serviceWorker, /validLessonPayload\(data, 'legacy'\)/u);
  assert.match(serviceWorker, /validLessonPayload\(data, 'canonical'\)/u);
  assert.match(serviceWorker, /const quickCheckProperty = shape === 'legacy' \? 'quickCheck' : 'quickChecks'/u);
  assert.match(serviceWorker, /lesson\.keyPoints\.length <= 4/u);
  assert.match(read('.github/workflows/build.yml'), /npm run build[\s\S]*npx cap sync android/u);
  const all = course.modules.flatMap(module => module.lessons);
  assert.equal(all.length, 55);
  assert.equal(new Set(all.map(lesson => lesson.id)).size, 55);
  for (const module of course.modules) {
    for (const [index, lesson] of module.lessons.entries()) {
      assert.deepEqual(Object.keys(lesson), ['id', 'titleIt', 'titleAr', 'summaryIt', 'summaryAr', 'keyPoints', 'trapWord', 'quickChecks']);
      assert.equal(lesson.id, `u${module.order_hint}-l${index + 1}`);
      for (const field of ['titleIt', 'titleAr', 'summaryIt', 'summaryAr']) assert.ok(lesson[field].trim(), `${lesson.id} ${field}`);
      const sentences = lesson.summaryIt.split(/(?<=[.!?])\s+(?=[A-ZÀÈÉÌÒÙ])/u).filter(Boolean);
      assert.ok(sentences.length >= 1, `${lesson.id} has an Italian summary`);
      if (!['u6-l6','u7-l6','u7-l7','u9-l7','u11-l6'].includes(lesson.id)) assert.ok(sentences.length <= 2, `${lesson.id} retains its concise historical Italian summary`);
      if (!['u6-l6','u7-l6','u7-l7','u9-l7','u11-l6'].includes(lesson.id)) assert.match(lesson.summaryAr, /\([^()]*[A-Za-zÀ-ÿ][^()]*\)/u, `${lesson.id} should include an Italian term in parentheses`);
      assert.ok(lesson.keyPoints.length >= 3 && lesson.keyPoints.length <= 4, `${lesson.id} key-point count`);
      assert.ok(lesson.keyPoints.every(point => Object.keys(point).join(',') === 'it,ar' && point.it.trim() && point.ar.trim()));
      assert.ok(lesson.quickChecks.length === 3, `${lesson.id} quick-check count`);
      assert.ok(lesson.quickChecks.every(question => Object.keys(question).join(',') === 'qIt,a,explainAr' && question.qIt.trim() && ['VERO', 'FALSO'].includes(question.a) && question.explainAr.trim()));
      assert.deepEqual(Object.keys(lesson.trapWord), ['word', 'reasonAr']);
      assert.ok((lesson.trapWord.word === '' && lesson.trapWord.reasonAr === '') || (lesson.trapWord.word.trim() && lesson.trapWord.reasonAr.trim()));
      assert.doesNotMatch(JSON.stringify(lesson), /<\/?[a-z][^>]*>/iu, `${lesson.id} must not contain HTML`);
    }
  }
});

test('lesson detail renders full bilingual support text, examples, pitfalls, and official sources for all 55 lessons', async () => {
  const support = json('data/lesson-support.json').lessons;
  const {renderLessonSections} = await import(path.join(root, 'src/lesson-template.mjs'));
  const compact = json('data/lessons-v2.json').modules.flatMap(module => module.lessons);
  assert.equal(compact.length, 55);
  for (const lesson of compact) {
    const extended = {...lesson, ...support[lesson.id]};
    const words = extended.body_it.trim().match(/[\p{L}\p{M}]+(?:[’'][\p{L}\p{M}]+)*/gu) || [];
    assert.ok(words.length >= 80 && words.length <= 120, `${lesson.id} full Italian body is visible-length content`);
    assert.ok(extended.example_it && extended.example_ar, `${lesson.id} has a bilingual example`);
    assert.ok(extended.pitfall_it && extended.pitfall_ar, `${lesson.id} has a bilingual pitfall`);
    assert.ok(extended.sources.length > 0, `${lesson.id} has official sources`);
    const markup = renderLessonSections(extended);
    for (const section of ['data-lesson-section=\"body\"', 'data-lesson-section=\"example\"', 'data-lesson-section=\"pitfall\"']) assert.ok(markup.includes(section), `${lesson.id} renders ${section}`);
    assert.ok(markup.includes(extended.body_it));
    assert.ok(markup.includes(extended.example_it));
    assert.ok(markup.includes(extended.pitfall_it));
  }
  const previousLesson = {...compact[0]};
  const previousMarkup = renderLessonSections(previousLesson);
  assert.ok(previousMarkup.includes('data-lesson-section=\"summary\"'));
  assert.ok(previousMarkup.includes('data-lesson-section=\"points\"'));
  assert.ok(!previousMarkup.includes('data-lesson-section=\"body\"'));
  const app = read('src/app.js');
  assert.match(app, /const sourceList=\[\.\.\.\(module\.sources\|\|\[\]\),\.\.\.\(lesson\.sources\|\|\[\]\)\]/u);
  assert.match(app, /class="lesson-sources"/u);
});

test('startup and service worker accept quickChecks and empty trapWord records', async () => {
  const files = new Map([
    ['/data/questions.json', 'data/questions.json'],
    ['/data/lessons-v2.json', 'data/lessons-v2.json'],
    ['/data/lessons.json', 'data/lessons.json'],
    ['/data/topic-labels.json', 'data/topic-labels.json'],
    ['/data/similar-groups.json', 'data/similar-groups.json'],
    ['/data/lesson-support.json', 'data/lesson-support.json'],
  ]);
  const {loadCourseData} = await import(path.join(root, 'src/startup.mjs'));
  const [, course] = await loadCourseData({fetchImpl: async url => ({
    ok: true,
    status: 200,
    headers: {get: name => name === 'content-type' ? 'application/json' : null},
    text: async () => read(files.get(url)),
  })});
  assert.equal(course.modules.flatMap(module => module.lessons).length, 55);
  const vm = require('node:vm');
  const sandbox = {self: {addEventListener() {}}};
  vm.runInNewContext(`${read('public/sw.js')}\nglobalThis.__validateJsonPayload = validJsonPayload;`, sandbox);
  assert.equal(sandbox.__validateJsonPayload('/data/lessons-v2.json', json('data/lessons-v2.json')), true);
  assert.equal(sandbox.__validateJsonPayload('/data/lessons.json', json('dist/data/lessons.json')), true);
});

test('startup falls back to the generated legacy lesson endpoint when canonical is unavailable', async () => {
  const files = new Map([
    ['/data/questions.json', 'data/questions.json'],
    ['/data/lessons.json', 'dist/data/lessons.json'],
    ['/data/topic-labels.json', 'data/topic-labels.json'],
    ['/data/similar-groups.json', 'data/similar-groups.json'],
    ['/data/lesson-support.json', 'data/lesson-support.json'],
  ]);
  const {loadCourseData} = await import(path.join(root, 'src/startup.mjs'));
  const [, course] = await loadCourseData({fetchImpl: async url => {
    if (url === '/data/lessons-v2.json') return {ok: false, status: 404, headers: {get: () => 'application/json'}};
    return {ok: true, status: 200, headers: {get: name => name === 'content-type' ? 'application/json' : null}, text: async () => read(files.get(url))};
  }});
  const lessons = course.modules.flatMap(module => module.lessons);
  assert.equal(lessons.length, 55);
  assert.ok(lessons.every(lesson => Array.isArray(lesson.quickChecks) && lesson.quickChecks.length === 3));
});

test('illustrated lessons render all supported SVG scene types', async () => {
  const support = json('data/lesson-support.json').lessons;
  const targetIds = new Set([
    ...Array.from({length: 4}, (_, i) => `u4-l${i + 1}`),
    ...Array.from({length: 4}, (_, i) => `u5-l${i + 1}`),
    ...Array.from({length: 4}, (_, i) => `u6-l${i + 1}`),
    'u6-l5',
    'u9-l6',
  ]);
  const {lessonAnimationMarkup, resolveSceneType} = await import(path.join(root, 'src/lesson-animation.mjs'));
  for (const scene of ['vulnerable-road-users', 'emergency', 'retromarcia', 'highway']) {
    const ids = Object.entries(support).filter(([, lesson]) => lesson.visual_script?.scene_id === scene).map(([id]) => id);
    assert.ok(ids.length > 0, `${scene} must be attached to a lesson`);
    assert.ok(ids.every(id => targetIds.has(id)), `${scene} must map to an approved lesson`);
    for (const id of ids) {
      const lesson = support[id];
      assert.equal(resolveSceneType(lesson), scene, `${id} scene resolution`);
      const markup = lessonAnimationMarkup(lesson);
      assert.ok(markup.includes(`data-scene="${scene}"`));
      assert.ok(markup.includes(`data-visual-path="inline-svg:${scene}"`));
      assert.match(markup, /<svg class="lesson-animation-svg"[^>]*aria-label="[^"]+"/u);
      assert.equal(lesson.visual_script.stages.length, 3, `${id} must retain all three staged explanations`);
    }
  }
});

test('GitHub Actions builds the current PWA consumed by Capacitor before Android sync', () => {
  const workflow = read('.github/workflows/build.yml');
  const release = json('dist/release.json');
  const lessonHash = sha256('data/lessons-v2.json');
  const {toLegacyLessons} = require('../scripts/lesson-schema.cjs');
  assert.equal(json('package.json').scripts.build, 'node scripts/build-pwa.cjs');
  assert.equal(json('capacitor.config.json').webDir, 'dist');
  assert.match(workflow, /npm run build[\s\S]*npx cap sync android/u);
  assert.equal(release.version, 95);
  assert.equal(release.lessonsSha256, lessonHash);
  assert.equal(sha256('dist/data/lessons-v2.json'), lessonHash);
  assert.deepEqual(json('dist/data/lessons.json'), toLegacyLessons(json('data/lessons-v2.json')));
  assert.equal(sha256('dist/app.bundle.js'), release.bundleSha256);
  assert.equal(sha256('public/app.bundle.js'), release.bundleSha256);
});

test('quick-check mistakes return tomorrow and a first correct answer returns in three days', async () => {
  const review = await import(path.join(root, 'src/quick-check-review.mjs'));
  const now = Date.UTC(2026, 10, 22);
  const wrong = review.scheduleQuickCheckAnswer({lessonId: 'u1-l1', questionIndex: 0, chosen: 'FALSO', expected: 'VERO', now});
  assert.equal(wrong.key, 'u1-l1::q1');
  assert.equal(wrong.dueAt, now + DAY);
  assert.deepEqual(wrong.wrongAnswers, ['u1-l1::q1']);
  assert.equal(review.isQuickCheckDue(wrong.schedule[wrong.key], now + DAY), true);
  const right = review.scheduleQuickCheckAnswer({schedule: wrong.schedule, wrongAnswers: wrong.wrongAnswers, lessonId: 'u1-l1', questionIndex: 0, chosen: 'VERO', expected: 'VERO', now: now + DAY});
  assert.equal(right.dueAt, now + DAY * 4);
  assert.deepEqual(right.wrongAnswers, []);
  assert.equal(review.isQuickCheckDue(right.schedule[right.key], right.dueAt - 1), false);
  assert.equal(review.isQuickCheckDue(right.schedule[right.key], right.dueAt), true);
  assert.equal(review.quickCheckId('bad-id', 0), '');
});

test('home page uses a vertical path with available, current, and complete lessons; it stores quick-check reviews', () => {
  const app = read('src/app.js');
  const start = app.indexOf('function homePage(){');
  const end = app.indexOf('function quickCheckDate(', start);
  const home = app.slice(start, end);
  const css = read('src/v57-learning-path.css');
  assert.match(home, /<ol class="lesson-path">/u);
  assert.match(home, /is-current/u);
  assert.match(home, /is-complete/u);
  assert.match(home, /is-available/u);
  assert.doesNotMatch(home, /is-locked|Bloccata|مقفل|annuncio/u);
  assert.doesNotMatch(app, /ensureLessonAccess|getLessonAccess/u);
  assert.match(home, /data-action="quick-error-review"/u);
  assert.match(css, /\.lesson-path\s*\{[^}]*display:\s*flex[^}]*flex-direction:\s*column/u);
  assert.match(css, /\.lesson-path-node\.is-complete[\s\S]*?background:\s*#1f754f/u);
  assert.doesNotMatch(css, /is-locked/u);
  assert.match(css, /#main \.wt-word\s*\{(?=[^}]*user-select:\s*none)(?=[^}]*cursor:\s*pointer)[^}]*\}/u);
  assert.match(app, /wrongAnswers:Array\.isArray\(raw\.wrongAnswers\)/u);
  assert.match(app, /quickCheckSchedule:raw\.quickCheckSchedule/u);
  assert.match(app, /persistState\(\);render\(currentView==='quick-errors'\?'quick-errors':'lesson'/u);
  assert.match(app, /function quickErrorReviewPage\(/u);
});

test('exam uses 30 random questions, 20 minutes, fails at the fourth mistake, and highlights unanswered items', () => {
  const app = read('src/app.js');
  assert.match(app, /if\(mode==='exam'\)candidates=shuffle\(candidates\)\.slice\(0,30\)/u);
  assert.match(app, /timerMinutes\*60/u);
  assert.match(app, /errors>=4\)\{finishExam\(false,false,true\);return;\}/u);
  assert.match(app, /endedByFourthError\?'Simulazione non superata al quarto errore'/u);
  assert.match(app, /quiz\.answers\.findIndex\(value=>value===null\)/u);
  assert.match(app, /const css=marked\?'is-flagged':hasAnswer\?'is-answered':'is-blank'/u);
});

test('word-tap translates from the local dictionary and resolves all required attached Italian pronouns', async () => {
  const translation = await import(path.join(root, 'src/lesson-translation.mjs'));
  const dictionary = json('data/italian_arabic_dictionary_lookup.json');
  await translation.loadLocalWordDictionary('/data/italian_arabic_dictionary_lookup.json', async () => ({ok: true, json: async () => dictionary}));
  assert.equal(translation.translateTappedWord('riconoscere', []).arabic, 'يتعرف على');
  for (const suffix of ['le', 'lo', 'la', 'ne', 'ci', 'vi', 'li']) {
    assert.equal(translation.translateTappedWord(`riconoscer${suffix}`, []).arabic, 'يتعرف على', suffix);
  }
  const app = read('src/app.js');
  assert.match(app, /class="wt-word" role="button" tabindex="0" data-term=/u);
  assert.match(app, /loadLocalWordDictionary\(\)\.then/u);
  assert.match(read('src/lesson-template.mjs'), /italianWordMarkup\(lesson\.summaryIt\)/u);
  assert.match(read('src/lesson-template.mjs'), /italianWordMarkup\(item\.it\)/u);
});
