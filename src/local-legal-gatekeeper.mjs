import {normalizeLegalQuery} from './local-legal-search.mjs';

const ITALIAN_ARTICLE_REFERENCE = /\bArt\.\s*(\d+)\b/iu;
const ARABIC_ARTICLE_REFERENCE = /المادة\s*(\d+)(?!\d)/u;
const ARABIC_ARTICLE_CITATION = /(?:\(?\s*)المادة\s*\d+(?:\s+من\s+قانون\s+(?:المرور|السير))?\s*\)?/u;
const SOURCE_ARTICLE_REFERENCE = /\bArt\.\s*(\d+)\b/iu;
const CORRUPTED_TEXT = /(?:\uFFFD|Ã[\u0080-\u00BF]|Â[\u0080-\u00BF]|â€|ï¿½)/u;
const ARABIC_SCRIPT = /\p{Script=Arabic}/u;
const LATIN_SCRIPT = /\p{Script=Latin}/u;
const MINIMUM_LENGTHS = Object.freeze({
  question_ar: 8,
  question_it: 8,
  answer_ar: 15,
  answer_it: 15
});
const ROAD_FEE_TERMS = new Set([
  'رسوم', 'اجره', 'pedaggio', 'pedaggi', 'casello', 'caselli',
  'tariffa', 'tariffe', 'toll', 'tolls'
]);
const ROAD_CLOSURE_TERMS = new Set([
  'اغلاق', 'مغلق', 'مغلقه', 'chiusura', 'chiusure', 'chiuso', 'chiusa',
  'chiudere', 'chiude', 'chiudono', 'closure', 'closing', 'closed'
]);
const CURRENT_DATABASE_CATEGORIES = new Set(['velocita', 'precedenze']);

function rejected(reason) {
  return {ok: false, reason};
}

function expectedArticleNumber(record) {
  if (!Array.isArray(record.sources) || record.sources.length === 0) return null;
  const numbers = record.sources.map(source => {
    if (!source || typeof source.reference !== 'string') return null;
    return SOURCE_ARTICLE_REFERENCE.exec(source.reference)?.[1] ?? null;
  });
  if (numbers.some(number => number === null) || new Set(numbers).size !== 1) return null;
  return numbers[0];
}

function textIsValid(record, field, minimumLength) {
  const value = record[field];
  return typeof value === 'string' &&
    [...value.trim()].length >= minimumLength &&
    !CORRUPTED_TEXT.test(value);
}

function hasLanguageDominance(value, languagePattern, citationPattern = null) {
  const body = citationPattern ? value.replace(citationPattern, ' ') : value;
  const letters = [...body].filter(character => /\p{L}/u.test(character));
  if (!letters.length) return false;
  const matchingLetters = letters.filter(character => languagePattern.test(character)).length;
  return matchingLetters / letters.length >= 0.6;
}

function categoryMatchesQuery(userQuery, record) {
  const category = normalizeLegalQuery(record.category)[0];
  if (!CURRENT_DATABASE_CATEGORIES.has(category)) return true;
  const terms = new Set(normalizeLegalQuery(userQuery));
  const mentionsRoadFees = [...terms].some(term => ROAD_FEE_TERMS.has(term));
  const mentionsRoadClosure = [...terms].some(term => ROAD_CLOSURE_TERMS.has(term));
  return !mentionsRoadFees && !mentionsRoadClosure;
}

export class StrictLegalGatekeeper {
  enforceLegalIntegrity(userQuery, record) {
    if (!record) return rejected('no-record');

    const articleNumber = expectedArticleNumber(record);
    if (!articleNumber) return rejected('missing-or-conflicting-source-reference');

    const italianReference = typeof record.answer_it === 'string'
      ? ITALIAN_ARTICLE_REFERENCE.exec(record.answer_it)?.[1]
      : null;
    if (!italianReference) return rejected('missing-italian-legal-reference');
    if (italianReference !== articleNumber) return rejected('italian-legal-reference-mismatch');

    const arabicReference = typeof record.answer_ar === 'string'
      ? ARABIC_ARTICLE_REFERENCE.exec(record.answer_ar)?.[1]
      : null;
    if (!arabicReference) return rejected('missing-arabic-legal-reference');
    if (arabicReference !== articleNumber) return rejected('arabic-legal-reference-mismatch');

    if (Object.entries(MINIMUM_LENGTHS).some(([field, minimum]) =>
      !textIsValid(record, field, minimum)
    )) return rejected('linguistic-integrity-failure');

    if (!hasLanguageDominance(record.question_ar, ARABIC_SCRIPT) ||
        !hasLanguageDominance(record.answer_ar, ARABIC_SCRIPT, ARABIC_ARTICLE_CITATION) ||
        !hasLanguageDominance(record.question_it, LATIN_SCRIPT) ||
        !hasLanguageDominance(record.answer_it, LATIN_SCRIPT, ITALIAN_ARTICLE_REFERENCE)) {
      return rejected('language-script-mismatch');
    }

    if (typeof record.category !== 'string' || !record.category.trim()) {
      return rejected('missing-category');
    }
    if (!categoryMatchesQuery(userQuery, record)) return rejected('context-mismatch');

    return {ok: true, record};
  }
}
