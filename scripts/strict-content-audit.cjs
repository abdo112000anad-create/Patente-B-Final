'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const FILES = Object.freeze({
  database: 'public/assets/local_legal_database.json',
  course: 'data/lessons.json',
  support: 'data/lesson-support.json'
});
const EXPECTED_MODULES = 11;
const EXPECTED_LESSONS = 50;
const EXPECTED_SUPPORT_RECORDS = 50;
const ARABIC_SCRIPT = /\p{Script=Arabic}/u;
const LATIN_SCRIPT = /\p{Script=Latin}/u;
const SOURCE_ARTICLE = /\bArt\.\s*(\d+)\b/iu;
const ARABIC_ARTICLES = /المادة\s*(\d+)(?!\d)/gu;

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function textLength(value) {
  return typeof value === 'string' ? Array.from(value.trim()).length : 0;
}

function checkText(errors, label, value, {minimum = 1, script = null} = {}) {
  if (textLength(value) < minimum) {
    errors.push(`${label}: missing or too short (minimum ${minimum} characters)`);
    return false;
  }
  if (script && !script.test(value)) {
    errors.push(`${label}: expected text in the required script`);
    return false;
  }
  return true;
}

function checkStringArray(errors, label, values, script) {
  if (!Array.isArray(values) || values.length === 0) {
    errors.push(`${label}: expected a non-empty array`);
    return;
  }
  values.forEach((value, index) => checkText(errors, `${label}[${index}]`, value, {script}));
}

function isHttpsUrl(value) {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

function auditDatabase(records, errors) {
  if (!Array.isArray(records) || records.length === 0) {
    errors.push('database: expected a non-empty JSON array');
    return;
  }

  const seen = new Set();
  records.forEach((record, index) => {
    const label = `database record ${record?.id ?? index + 1}`;
    if (!isObject(record)) {
      errors.push(`${label}: expected an object`);
      return;
    }

    if (!Number.isSafeInteger(record.id) || record.id < 1) {
      errors.push(`${label}: id must be a positive safe integer`);
    } else if (seen.has(record.id)) {
      errors.push(`${label}: duplicate id`);
    } else {
      seen.add(record.id);
    }

    checkText(errors, `${label}.question_ar`, record.question_ar, {minimum: 5, script: ARABIC_SCRIPT});
    checkText(errors, `${label}.question_it`, record.question_it, {minimum: 5, script: LATIN_SCRIPT});
    checkText(errors, `${label}.answer_ar`, record.answer_ar, {minimum: 10, script: ARABIC_SCRIPT});
    checkText(errors, `${label}.answer_it`, record.answer_it, {minimum: 10, script: LATIN_SCRIPT});
    checkText(errors, `${label}.category`, record.category);

    if (typeof record.question_ar === 'string' && !/[؟?]$/u.test(record.question_ar.trim())) {
      errors.push(`${label}.question_ar: must end with an Arabic or standard question mark`);
    }
    if (typeof record.question_it === 'string' && !record.question_it.trim().endsWith('?')) {
      errors.push(`${label}.question_it: must end with a question mark`);
    }
    for (const field of ['answer_ar', 'answer_it']) {
      if (typeof record[field] === 'string' && !record[field].trim().endsWith('.')) {
        errors.push(`${label}.${field}: must end with a period`);
      }
    }

    const italianArticles = typeof record.answer_it === 'string'
      ? [...record.answer_it.matchAll(/\bArt\.\s*(\d+)\b/giu)].map(match => match[1])
      : [];
    const arabicArticles = typeof record.answer_ar === 'string'
      ? [...record.answer_ar.matchAll(ARABIC_ARTICLES)].map(match => match[1])
      : [];
    const unique = values => [...new Set(values)].sort((a, b) => Number(a) - Number(b));
    const sourceArticles = Array.isArray(record.sources)
      ? record.sources.map(source => typeof source?.reference === 'string'
        ? SOURCE_ARTICLE.exec(source.reference)?.[1] ?? null
        : null).filter(Boolean)
      : [];
    const italianSet = new Set(italianArticles);
    const arabicSet = new Set(arabicArticles);
    const sourceSet = new Set(sourceArticles);
    if (italianArticles.length === 0) errors.push(`${label}.answer_it: missing official Art. citation`);
    if (arabicArticles.length === 0) errors.push(`${label}.answer_ar: missing المادة citation`);
    if (italianArticles.length && arabicArticles.length &&
        JSON.stringify(unique(italianArticles)) !== JSON.stringify(unique(arabicArticles))) {
      errors.push(`${label}: Arabic and Italian article numbers differ`);
    }
    for (const article of new Set(italianArticles)) {
      if (!sourceSet.has(article)) errors.push(`${label}.answer_it: Art. ${article} has no matching source`);
    }
    for (const article of new Set(arabicArticles)) {
      if (!sourceSet.has(article)) errors.push(`${label}.answer_ar: المادة ${article} has no matching source`);
    }

    if (!Array.isArray(record.keywords) || record.keywords.length === 0 ||
        record.keywords.some(keyword => typeof keyword !== 'string' || !keyword.trim())) {
      errors.push(`${label}.keywords: expected non-empty keyword strings`);
    }
    if (!Array.isArray(record.required_signal_groups) || record.required_signal_groups.length === 0 ||
        record.required_signal_groups.some(group => !Array.isArray(group) || group.length === 0 ||
          group.some(term => typeof term !== 'string' || !term.trim()))) {
      errors.push(`${label}.required_signal_groups: expected non-empty groups of keyword strings`);
    }

    if (!Array.isArray(record.sources) || record.sources.length === 0) {
      errors.push(`${label}.sources: at least one official source with an article reference is required`);
      return;
    }
    record.sources.forEach((source, sourceIndex) => {
      const sourceLabel = `${label}.sources[${sourceIndex}]`;
      if (!isObject(source)) {
        errors.push(`${sourceLabel}: expected an object`);
        return;
      }
      checkText(errors, `${sourceLabel}.name`, source.name);
      checkText(errors, `${sourceLabel}.reference`, source.reference);
      if (!isHttpsUrl(source.url)) errors.push(`${sourceLabel}.url: must be a valid HTTPS URL`);
      const sourceMatch = typeof source.reference === 'string'
        ? SOURCE_ARTICLE.exec(source.reference)
        : null;
      if (!sourceMatch) {
        errors.push(`${sourceLabel}.reference: missing Art. number`);
      } else if (italianSet.size && (!italianSet.has(sourceMatch[1]) || !arabicSet.has(sourceMatch[1]))) {
        errors.push(`${sourceLabel}.reference: does not match the answer's cited articles`);
      }
    });
  });
}

function auditModuleSources(module, label, errors) {
  if (!Array.isArray(module.sources) || module.sources.length === 0) {
    errors.push(`${label}.sources: at least one documented source is required`);
    return;
  }
  module.sources.forEach((source, index) => {
    const sourceLabel = `${label}.sources[${index}]`;
    if (!isObject(source)) {
      errors.push(`${sourceLabel}: expected an object`);
      return;
    }
    if (!isHttpsUrl(source.url)) errors.push(`${sourceLabel}.url: must be a valid HTTPS URL`);
    checkText(errors, `${sourceLabel}.title_it`, source.title_it, {script: LATIN_SCRIPT});
    checkText(errors, `${sourceLabel}.title_ar`, source.title_ar, {script: ARABIC_SCRIPT});
    checkText(errors, `${sourceLabel}.legal_reference`, source.legal_reference);
    checkText(errors, `${sourceLabel}.legal_reference_it`, source.legal_reference_it);
  });
}

function auditModuleQuiz(module, label, errors) {
  if (module.quiz === undefined) return;
  if (!Array.isArray(module.quiz) || module.quiz.length === 0) {
    errors.push(`${label}.quiz: when present, must be a non-empty array`);
    return;
  }
  module.quiz.forEach((item, index) => {
    const itemLabel = `${label}.quiz[${index}]`;
    if (!isObject(item)) {
      errors.push(`${itemLabel}: expected an object`);
      return;
    }
    checkText(errors, `${itemLabel}.prompt_ar`, item.prompt_ar, {minimum: 5, script: ARABIC_SCRIPT});
    checkText(errors, `${itemLabel}.prompt_it`, item.prompt_it, {minimum: 5, script: LATIN_SCRIPT});
    checkText(errors, `${itemLabel}.explanation_ar`, item.explanation_ar, {script: ARABIC_SCRIPT});
    checkText(errors, `${itemLabel}.explanation_it`, item.explanation_it, {script: LATIN_SCRIPT});
    for (const field of ['options_ar', 'options_it']) {
      if (!Array.isArray(item[field]) || item[field].length !== 3) {
        errors.push(`${itemLabel}.${field}: expected exactly three options`);
      } else {
        item[field].forEach((option, optionIndex) =>
          checkText(errors, `${itemLabel}.${field}[${optionIndex}]`, option));
      }
    }
    if (!Number.isInteger(item.correct_index) || item.correct_index < 0 || item.correct_index > 2) {
      errors.push(`${itemLabel}.correct_index: must identify one of the three options`);
    }
  });
}

function auditLesson(lesson, moduleId, index, lessonIds, errors) {
  const label = `lesson ${lesson?.id ?? `${moduleId || 'unknown'}#${index + 1}`}`;
  if (!isObject(lesson)) {
    errors.push(`${label}: expected an object`);
    return;
  }
  if (typeof lesson.id !== 'string' || !/^u\d+-l\d+$/u.test(lesson.id)) {
    errors.push(`${label}.id: must match uN-lN`);
  } else if (lessonIds.has(lesson.id)) {
    errors.push(`${label}.id: duplicate lesson id`);
  } else {
    lessonIds.set(lesson.id, lesson);
  }

  checkText(errors, `${label}.titleIt`, lesson.titleIt, {minimum: 2, script: LATIN_SCRIPT});
  checkText(errors, `${label}.titleAr`, lesson.titleAr, {minimum: 2, script: ARABIC_SCRIPT});
  checkText(errors, `${label}.summaryIt`, lesson.summaryIt, {minimum: 10, script: LATIN_SCRIPT});
  checkText(errors, `${label}.summaryAr`, lesson.summaryAr, {minimum: 10, script: ARABIC_SCRIPT});

  if (!Array.isArray(lesson.keyPoints) || lesson.keyPoints.length < 3 || lesson.keyPoints.length > 4) {
    errors.push(`${label}.keyPoints: expected three or four bilingual points`);
  } else {
    lesson.keyPoints.forEach((point, pointIndex) => {
      const pointLabel = `${label}.keyPoints[${pointIndex}]`;
      if (!isObject(point)) {
        errors.push(`${pointLabel}: expected an object`);
        return;
      }
      checkText(errors, `${pointLabel}.it`, point.it, {script: LATIN_SCRIPT});
      checkText(errors, `${pointLabel}.ar`, point.ar, {script: ARABIC_SCRIPT});
    });
  }

  if (lesson.trapWord !== undefined && lesson.trapWord !== null) {
    if (!isObject(lesson.trapWord) || typeof lesson.trapWord.word !== 'string' ||
        typeof lesson.trapWord.reasonAr !== 'string') {
      errors.push(`${label}.trapWord: when present, must contain string word and reasonAr fields`);
    }
  }

  if (!Array.isArray(lesson.quickChecks) || lesson.quickChecks.length !== 3) {
    errors.push(`${label}.quickChecks: expected exactly three VERO/FALSO checks`);
  } else {
    lesson.quickChecks.forEach((check, checkIndex) => {
      const checkLabel = `${label}.quickChecks[${checkIndex}]`;
      if (!isObject(check)) {
        errors.push(`${checkLabel}: expected an object`);
        return;
      }
      checkText(errors, `${checkLabel}.qIt`, check.qIt, {minimum: 5, script: LATIN_SCRIPT});
      if (!['VERO', 'FALSO'].includes(check.a)) errors.push(`${checkLabel}.a: must be VERO or FALSO`);
      checkText(errors, `${checkLabel}.explainAr`, check.explainAr, {minimum: 5, script: ARABIC_SCRIPT});
    });
  }
}

function auditCourse(course, support, errors) {
  const lessonIds = new Map();
  if (!isObject(course)) {
    errors.push('course: expected a JSON object');
    return {modules: 0, lessons: 0, lessonIds};
  }
  checkText(errors, 'course.title_ar', course.title_ar, {script: ARABIC_SCRIPT});
  checkText(errors, 'course.disclaimer_ar', course.disclaimer_ar, {script: ARABIC_SCRIPT});
  if (!Number.isSafeInteger(course.schema_version) || course.schema_version < 1) {
    errors.push('course.schema_version: expected a positive integer');
  }
  if (!Number.isSafeInteger(course.bank_topics_count) || course.bank_topics_count < 1) {
    errors.push('course.bank_topics_count: expected a positive integer');
  }
  if (!Array.isArray(course.modules)) {
    errors.push('course.modules: expected an array');
    return {modules: 0, lessons: 0, lessonIds};
  }
  if (course.modules.length !== EXPECTED_MODULES || course.module_count !== EXPECTED_MODULES) {
    errors.push(`course: expected ${EXPECTED_MODULES} modules; found ${course.modules.length} (declared ${course.module_count})`);
  }

  const moduleIds = new Set();
  for (const [moduleIndex, module] of course.modules.entries()) {
    const label = `module ${module?.module_id ?? moduleIndex + 1}`;
    if (!isObject(module)) {
      errors.push(`${label}: expected an object`);
      continue;
    }
    if (typeof module.module_id !== 'string' || !module.module_id.trim()) {
      errors.push(`${label}.module_id: required`);
    } else if (moduleIds.has(module.module_id)) {
      errors.push(`${label}.module_id: duplicate`);
    } else {
      moduleIds.add(module.module_id);
    }
    checkText(errors, `${label}.title_it`, module.title_it, {script: LATIN_SCRIPT});
    checkText(errors, `${label}.title_ar`, module.title_ar, {script: ARABIC_SCRIPT});
    checkText(errors, `${label}.intro_it`, module.intro_it, {minimum: 10, script: LATIN_SCRIPT});
    checkText(errors, `${label}.intro_ar`, module.intro_ar, {minimum: 10, script: ARABIC_SCRIPT});
    checkStringArray(errors, `${label}.objectives_it`, module.objectives_it, LATIN_SCRIPT);
    checkStringArray(errors, `${label}.objectives_ar`, module.objectives_ar, ARABIC_SCRIPT);
    auditModuleSources(module, label, errors);
    auditModuleQuiz(module, label, errors);

    if (module.lessons !== undefined && !Array.isArray(module.lessons)) {
      errors.push(`${label}.lessons: when present, must be an array`);
    } else {
      (module.lessons || []).forEach((lesson, lessonIndex) =>
        auditLesson(lesson, module.module_id, lessonIndex, lessonIds, errors));
    }
  }

  if (lessonIds.size !== EXPECTED_LESSONS) {
    errors.push(`course: expected ${EXPECTED_LESSONS} unique lessons; found ${lessonIds.size}`);
  }
  auditLessonSupport(support, lessonIds, errors);
  return {modules: course.modules.length, lessons: lessonIds.size, lessonIds};
}

function auditLessonSupport(support, lessonIds, errors) {
  if (!isObject(support) || !isObject(support.lessons)) {
    errors.push('lesson support: expected an object with a lessons map');
    return;
  }
  if (!Number.isSafeInteger(support.schema_version) || support.schema_version < 1) {
    errors.push('lesson support.schema_version: expected a positive integer');
  }
  const supportEntries = Object.entries(support.lessons);
  if (supportEntries.length !== EXPECTED_SUPPORT_RECORDS) {
    errors.push(`lesson support: expected ${EXPECTED_SUPPORT_RECORDS} records; found ${supportEntries.length}`);
  }

  for (const lessonId of lessonIds.keys()) {
    if (!Object.hasOwn(support.lessons, lessonId)) errors.push(`lesson support: missing record for ${lessonId}`);
  }
  for (const [lessonId, entry] of supportEntries) {
    const lesson = lessonIds.get(lessonId);
    const label = `lesson support ${lessonId}`;
    if (!lesson) errors.push(`${label}: does not correspond to a course lesson`);
    if (!isObject(entry)) {
      errors.push(`${label}: expected an object`);
      continue;
    }
    checkText(errors, `${label}.heading_it`, entry.heading_it, {script: LATIN_SCRIPT});
    checkText(errors, `${label}.heading_ar`, entry.heading_ar, {script: ARABIC_SCRIPT});
    checkText(errors, `${label}.body_it`, entry.body_it, {minimum: 10, script: LATIN_SCRIPT});
    checkText(errors, `${label}.body_ar`, entry.body_ar, {minimum: 10, script: ARABIC_SCRIPT});
    if (lesson && (entry.heading_it !== lesson.titleIt || entry.heading_ar !== lesson.titleAr)) {
      errors.push(`${label}: bilingual headings do not match the source lesson`);
    }

    if (!Array.isArray(entry.key_points) || entry.key_points.length < 3 || entry.key_points.length > 4) {
      errors.push(`${label}.key_points: expected three or four bilingual points`);
    } else {
      entry.key_points.forEach((point, index) => {
        const pointLabel = `${label}.key_points[${index}]`;
        if (!isObject(point)) {
          errors.push(`${pointLabel}: expected an object`);
          return;
        }
        checkText(errors, `${pointLabel}.it`, point.it, {script: LATIN_SCRIPT});
        checkText(errors, `${pointLabel}.ar`, point.ar, {script: ARABIC_SCRIPT});
      });
      if (lesson && Array.isArray(lesson.keyPoints)) {
        for (const point of lesson.keyPoints) {
          const mirrored = entry.key_points.some(item => item?.it === point.it && item?.ar === point.ar);
          if (!mirrored) errors.push(`${label}.key_points: missing source point ${point.it}`);
        }
      }
    }

    if (!Array.isArray(entry.quick_check) || entry.quick_check.length !== 3) {
      errors.push(`${label}.quick_check: expected exactly three checks`);
    } else {
      entry.quick_check.forEach((check, index) => {
        const checkLabel = `${label}.quick_check[${index}]`;
        if (!isObject(check)) {
          errors.push(`${checkLabel}: expected an object`);
          return;
        }
        checkText(errors, `${checkLabel}.statement_it`, check.statement_it, {minimum: 5, script: LATIN_SCRIPT});
        if (!['VERO', 'FALSO'].includes(check.answer)) errors.push(`${checkLabel}.answer: must be VERO or FALSO`);
        checkText(errors, `${checkLabel}.explanation_ar`, check.explanation_ar, {minimum: 5, script: ARABIC_SCRIPT});
      });
      if (lesson && Array.isArray(lesson.quickChecks) && entry.quick_check.length === lesson.quickChecks.length) {
        entry.quick_check.forEach((check, index) => {
          const source = lesson.quickChecks[index];
          if (check.statement_it !== source.qIt || check.answer !== source.a || check.explanation_ar !== source.explainAr) {
            errors.push(`${label}.quick_check[${index}]: does not match the source lesson`);
          }
        });
      }
    }
  }
}

function auditProjectData({database, course, support}) {
  const errors = [];
  auditDatabase(database, errors);
  const courseSummary = auditCourse(course, support, errors);
  return {
    errors,
    summary: {
      databaseRecords: Array.isArray(database) ? database.length : 0,
      modules: courseSummary.modules,
      lessons: courseSummary.lessons,
      supportRecords: isObject(support?.lessons) ? Object.keys(support.lessons).length : 0
    }
  };
}

function readJson(root, relativePath, errors) {
  const fullPath = path.join(root, relativePath);
  try {
    return JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  } catch (error) {
    errors.push(`${relativePath}: unable to read or parse JSON (${error.message})`);
    return null;
  }
}

function runAudit(root = ROOT) {
  const loadErrors = [];
  const database = readJson(root, FILES.database, loadErrors);
  const course = readJson(root, FILES.course, loadErrors);
  const support = readJson(root, FILES.support, loadErrors);
  const result = auditProjectData({database, course, support});
  return {...result, errors: [...loadErrors, ...result.errors]};
}

if (require.main === module) {
  const result = runAudit();
  if (result.errors.length > 0) {
    console.error(`STRICT CONTENT AUDIT FAILED: ${result.errors.length} issue(s)`);
    for (const error of result.errors) console.error(`- ${error}`);
    process.exitCode = 1;
  } else {
    const {databaseRecords, modules, lessons, supportRecords} = result.summary;
    console.log(`Strict content audit passed (structural/reference checks only): ${databaseRecords} assistant legal records; ${modules} modules; ${lessons} lessons; ${supportRecords} support records.`);
    console.log('This audit checks required text, language scripts, citations, source metadata, counts, and lesson/support alignment; it does not certify legal accuracy or completeness.');
  }
}

module.exports = {auditProjectData, runAudit};
