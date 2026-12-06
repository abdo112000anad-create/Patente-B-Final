'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const FILES = Object.freeze({
  database: 'public/assets/local_legal_database.json',
  course: 'data/lessons.json',
  support: 'data/lesson-support.json',
  questionBank: 'data/questions.json'
});
const EXPECTED_MODULES = 11;
const EXPECTED_LESSONS = 50;
const EXPECTED_SUPPORT_RECORDS = 50;
const EXPECTED_QUESTION_BANK_RECORDS = 7020;
const ARABIC_SCRIPT = /\p{Script=Arabic}/u;
const LATIN_SCRIPT = /\p{Script=Latin}/u;
const SOURCE_ARTICLE = /\bArt\.\s*(\d+)\b/iu;
const MIT_HISTORICAL_GUIDANCE_URL = 'https://www.mit.gov.it/comunicazione/news/linee-guida-per-il-trasporto-scolastico-dedicato-scuolabus';
const TRUNCATED_TOPIC_ENDING = /\s+(?:di|a|ad|da|in|con|su|per|tra|fra|del|dello|della|dell|dei|degli|delle|alla|allo|alle|agli|all|nel|nello|nella|nei|negli|nelle|sul|sullo|sulla|sui|sugli|sulle)$/iu;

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

function extractArabicArticleNumbers(value) {
  const normalized = String(value ?? '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .replace(/ـ/gu, '');
  return [...normalized.matchAll(/(?:للمادة|المادة)\s*(\d+)(?!\d)/gu)].map(match => match[1]);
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

    const isMitHistoricalGuidance = record.id === 36 &&
      record.researchStatus === 'verified_historical_guidance_only' &&
      Array.isArray(record.sources) &&
      record.sources.some(source => source?.url === MIT_HISTORICAL_GUIDANCE_URL &&
        typeof source.reference === 'string' && /2020/u.test(source.reference) && /MIT/iu.test(source.reference)) &&
      typeof record.answer_it === 'string' && /fonte storica/iu.test(record.answer_it) &&
      typeof record.answer_ar === 'string' && /مصدر تاريخي/u.test(record.answer_ar);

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
      ? extractArabicArticleNumbers(record.answer_ar)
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
    if (italianArticles.length === 0 && !isMitHistoricalGuidance) errors.push(`${label}.answer_it: missing official Art. citation`);
    if (arabicArticles.length === 0 && !isMitHistoricalGuidance) errors.push(`${label}.answer_ar: missing المادة citation`);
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
      errors.push(`${label}.sources: at least one documented source is required`);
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
        if (!isMitHistoricalGuidance || source.url !== MIT_HISTORICAL_GUIDANCE_URL) {
          errors.push(`${sourceLabel}.reference: missing Art. number`);
        }
      } else if (italianSet.size && (!italianSet.has(sourceMatch[1]) || !arabicSet.has(sourceMatch[1]))) {
        errors.push(`${sourceLabel}.reference: does not match the answer's cited articles`);
      }
    });
  });
}

function auditQuestionBank(bank, support, errors, warnings) {
  if (!isObject(bank)) {
    errors.push('question bank: expected a JSON object');
    return {questions: 0, topics: 0};
  }
  if (!Array.isArray(bank.questions)) {
    errors.push('question bank.questions: expected an array');
    return {questions: 0, topics: 0};
  }

  const records = bank.questions;
  if (!Number.isSafeInteger(bank.count) || bank.count !== records.length) {
    errors.push(`question bank.count: declared ${bank.count}; found ${records.length} records`);
  }
  if (records.length !== EXPECTED_QUESTION_BANK_RECORDS) {
    errors.push(`question bank: expected ${EXPECTED_QUESTION_BANK_RECORDS} records; found ${records.length}`);
  }
  if (!isHttpsUrl(bank.sourceUrl)) errors.push('question bank.sourceUrl: must be a valid HTTPS URL');
  if (!isHttpsUrl(bank.sourcePortalPage)) errors.push('question bank.sourcePortalPage: must be a valid HTTPS URL');
  checkText(errors, 'question bank.translationMethod', bank.translationMethod, {minimum: 20});
  if (bank.translationLanguage !== 'ar') errors.push('question bank.translationLanguage: expected ar');
  if (typeof bank.translationReviewedByHuman !== 'boolean') {
    errors.push('question bank.translationReviewedByHuman: expected a boolean');
  } else if (!bank.translationReviewedByHuman) {
    warnings.push('question bank: Arabic translations have not been reviewed by a human; structural checks do not establish semantic translation accuracy.');
  }

  const seenIds = new Set();
  const topics = new Set();
  records.forEach((record, index) => {
    const label = `question bank record ${record?.id ?? index + 1}`;
    if (!isObject(record)) {
      errors.push(`${label}: expected an object`);
      return;
    }
    if (!Number.isSafeInteger(record.id) || record.id < 1) {
      errors.push(`${label}.id: must be a positive safe integer`);
    } else if (seenIds.has(record.id)) {
      errors.push(`${label}.id: duplicate`);
    } else {
      seenIds.add(record.id);
    }
    checkText(errors, `${label}.it`, record.it, {minimum: 5, script: LATIN_SCRIPT});
    checkText(errors, `${label}.ar`, record.ar, {minimum: 5, script: ARABIC_SCRIPT});
    checkText(errors, `${label}.topic`, record.topic, {script: LATIN_SCRIPT});
    if (typeof record.topic === 'string' && record.topic.trim()) {
      topics.add(record.topic);
      if (TRUNCATED_TOPIC_ENDING.test(record.topic.trim())) {
        errors.push(`${label}.topic: appears truncated at a trailing Italian preposition`);
      }
    }
    if (!['VERO', 'FALSO'].includes(record.answer)) errors.push(`${label}.answer: must be VERO or FALSO`);
    if (!Number.isSafeInteger(record.page) || record.page < 1) errors.push(`${label}.page: must be a positive integer`);
    if (typeof record.hasFigureRef !== 'boolean') errors.push(`${label}.hasFigureRef: must be a boolean`);
    if (!(record.image === undefined || record.image === null || (typeof record.image === 'string' && record.image.trim()))) {
      errors.push(`${label}.image: expected a non-empty path or null`);
    }
  });

  const supportTopics = new Set();
  if (!isObject(support?.lessons)) {
    errors.push('question bank: lesson support map is required to verify bank_topics');
  } else {
    for (const [lessonId, entry] of Object.entries(support.lessons)) {
      if (!isObject(entry)) continue;
      if (!Array.isArray(entry.bank_topics) || entry.bank_topics.length === 0) {
        errors.push(`lesson support ${lessonId}.bank_topics: expected a non-empty array`);
        continue;
      }
      for (const topic of entry.bank_topics) {
        if (typeof topic !== 'string' || !topic.trim()) {
          errors.push(`lesson support ${lessonId}.bank_topics: entries must be non-empty strings`);
          continue;
        }
        if (!topics.has(topic)) errors.push(`lesson support ${lessonId}.bank_topics: topic is not present in the question bank`);
        else supportTopics.add(topic);
      }
    }
    for (const topic of topics) {
      if (!supportTopics.has(topic)) errors.push(`question bank topic is not mapped to lesson support: ${topic}`);
    }
  }
  return {questions: records.length, topics: topics.size};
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

function auditProjectData({database, questionBank, course, support}) {
  const errors = [];
  const warnings = [];
  auditDatabase(database, errors);
  const bankSummary = auditQuestionBank(questionBank, support, errors, warnings);
  const courseSummary = auditCourse(course, support, errors);
  return {
    errors,
    warnings,
    summary: {
      databaseRecords: Array.isArray(database) ? database.length : 0,
      questionBankQuestions: bankSummary.questions,
      questionBankTopics: bankSummary.topics,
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
  const questionBank = readJson(root, FILES.questionBank, loadErrors);
  const course = readJson(root, FILES.course, loadErrors);
  const support = readJson(root, FILES.support, loadErrors);
  const result = auditProjectData({database, questionBank, course, support});
  return {...result, errors: [...loadErrors, ...result.errors]};
}

if (require.main === module) {
  const result = runAudit();
  for (const warning of result.warnings) console.warn(`WARNING: ${warning}`);
  if (result.errors.length > 0) {
    console.error(`STRICT CONTENT AUDIT FAILED: ${result.errors.length} issue(s)`);
    for (const error of result.errors) console.error(`- ${error}`);
    process.exitCode = 1;
  } else {
    const {databaseRecords, questionBankQuestions, questionBankTopics, modules, lessons, supportRecords} = result.summary;
    console.log(`Strict content audit passed (structural/reference checks only): ${databaseRecords} assistant legal records; ${questionBankQuestions} bank questions across ${questionBankTopics} topics; ${modules} modules; ${lessons} lessons; ${supportRecords} support records.`);
    console.log('This audit checks required text, language scripts, IDs, source metadata, counts, bank-topic/support alignment, and lesson/support alignment; it does not certify legal accuracy or semantic Arabic translation.');
  }
}

module.exports = {auditProjectData, runAudit};
