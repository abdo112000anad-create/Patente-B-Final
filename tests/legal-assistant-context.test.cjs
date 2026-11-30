'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const lessonData = require('../data/lessons.json');
const supportData = require('../data/lesson-support.json');

test('lesson context maps the actual runtime lesson, details, examples, checks, and official sources', async () => {
  const {buildLegalAssistantLessonContext} = await import('../src/legal-assistant-context.mjs');
  const modules = lessonData.modules.map(module => ({
    ...module,
    lessons: module.lessons.map(lesson => ({
      ...lesson,
      ...(supportData.lessons[lesson.id] || {}),
      heading_it: lesson.titleIt,
      heading_ar: lesson.titleAr
    }))
  }));
  const module = modules[0];
  const lesson = module.lessons[0];
  const context = buildLegalAssistantLessonContext(modules, module.module_id, 0);
  assert.match(context.titleAr, /أجزاء الطريق/u);
  assert.match(context.titleIt, /Le parti della strada/u);
  assert.equal(context.summaryAr, lesson.summaryAr);
  assert.equal(context.bodyAr, lesson.body_ar);
  assert.equal(context.exampleAr, lesson.example_ar);
  assert.equal(context.pitfallAr, lesson.pitfall_ar);
  assert.deepEqual(context.keyPoints, lesson.key_points);
  assert.equal(context.commonMistakes.length, lesson.common_mistakes.length);
  assert.equal(context.quickChecks.length, 3);
  assert.ok(context.sources.length > 0);
  assert.ok(context.sourceCatalog.length >= context.sources.length);
  assert.equal(new Set(context.sourceCatalog.map(source => source.url)).size, context.sourceCatalog.length);
});

test('missing lesson returns no false context but still exposes the trusted-course source catalog', async () => {
  const {buildLegalAssistantLessonContext} = await import('../src/legal-assistant-context.mjs');
  const modules = lessonData.modules;
  const context = buildLegalAssistantLessonContext(modules, 'not-a-module', 0);
  assert.deepEqual(context.sources, []);
  assert.ok(context.sourceCatalog.length > 0);
  assert.ok(context.sourceCatalog.every(source => typeof source.url === 'string'));
});
