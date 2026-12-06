import {normalizeLegalQuery} from './local-legal-search.mjs';

const ITALIAN_ARTICLE_REFERENCE = /\bArt\.\s*(\d+)\b/iu;
const ITALIAN_ARTICLE_REFERENCES = /\bArt\.\s*(\d+)\b/giu;
const ARABIC_ARTICLE_REFERENCES = /(?:للمادة|المادة)\s*(\d+)(?!\d)/gu;
const ARABIC_ARTICLE_CITATION = /(?:\(?\s*)(?:للمادة|المادة)\s*\d+(?:\s+من\s+قانون\s+(?:المرور|السير))?\s*\)?/gu;
const SOURCE_ARTICLE_REFERENCE = /\bArt\.\s*(\d+)\b/iu;
const MIT_HISTORICAL_GUIDANCE_URL = 'https://www.mit.gov.it/comunicazione/news/linee-guida-per-il-trasporto-scolastico-dedicato-scuolabus';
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
const ROAD_PARTS_CATEGORY = 'definizioni';
const ROAD_PARTS_CONFOUNDERS = new Set(['non', 'nessun', 'nessuna', 'senza', 'escluso', 'esclusa', 'diverso', 'diversa', 'niente', 'ليس', 'لا', 'دون', 'بدون', 'غير', 'ماعدا', 'باستثناء', 'مختلف']);

function rejected(reason) {
  return {ok: false, reason};
}

function articleNumbers(text, pattern) {
  return typeof text === 'string' ? [...text.matchAll(pattern)].map(match => match[1]) : [];
}

function sameArticleSet(left, right) {
  const a = [...new Set(left)].sort((x, y) => Number(x) - Number(y));
  const b = [...new Set(right)].sort((x, y) => Number(x) - Number(y));
  return a.length === b.length && a.every((number, index) => number === b[index]);
}

function expectedArticleNumbers(record) {
  if (!Array.isArray(record.sources) || record.sources.length === 0) return null;
  const numbers = record.sources.map(source => {
    if (!source || typeof source.reference !== 'string') return null;
    return SOURCE_ARTICLE_REFERENCE.exec(source.reference)?.[1] ?? null;
  });
  if (numbers.some(number => number === null)) return null;
  return [...new Set(numbers)];
}

function isHistoricalMitGuidance(record) {
  return record?.id === 36 &&
    record.researchStatus === 'verified_historical_guidance_only' &&
    Array.isArray(record.sources) &&
    record.sources.some(source => source?.url === MIT_HISTORICAL_GUIDANCE_URL &&
      typeof source.reference === 'string' && /2020/u.test(source.reference) && /MIT/iu.test(source.reference)) &&
    typeof record.answer_it === 'string' && /fonte storica/iu.test(record.answer_it) &&
    typeof record.answer_ar === 'string' && /مصدر تاريخي/u.test(record.answer_ar);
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
  const terms = new Set(normalizeLegalQuery(userQuery));
  if (category === ROAD_PARTS_CATEGORY) {
    const raw = String(userQuery || '').normalize('NFKC').toLowerCase();
    const explicitNegationOrContrast = /(?:^|[^\p{L}])(?:non|nessun[ao]?|senza|esclus[oa]|divers[oa]|niente|لا|ليس|ليست|دون|بدون|غير|ماعدا|باستثناء|أم)(?:$|[^\p{L}])/u.test(raw);
    return !explicitNegationOrContrast && ![...terms].some(term => ROAD_PARTS_CONFOUNDERS.has(term));
  }
  if (!CURRENT_DATABASE_CATEGORIES.has(category)) return true;
  const mentionsRoadFees = [...terms].some(term => ROAD_FEE_TERMS.has(term));
  const mentionsRoadClosure = [...terms].some(term => ROAD_CLOSURE_TERMS.has(term));
  return !mentionsRoadFees && !mentionsRoadClosure;
}

export class StrictLegalGatekeeper {
  enforceLegalIntegrity(userQuery, record) {
    if (!record) return rejected('no-record');

    const historicalGuidance = isHistoricalMitGuidance(record);
    const sourceArticleNumbers = expectedArticleNumbers(record);
    if (!sourceArticleNumbers && !historicalGuidance) return rejected('missing-or-conflicting-source-reference');

    if (!historicalGuidance) {
      const italianReferences = articleNumbers(record.answer_it, ITALIAN_ARTICLE_REFERENCES);
      if (italianReferences.length === 0) return rejected('missing-italian-legal-reference');
      if (!sameArticleSet(italianReferences, sourceArticleNumbers)) return rejected('italian-legal-reference-mismatch');

      const arabicReferences = articleNumbers(record.answer_ar, ARABIC_ARTICLE_REFERENCES);
      if (arabicReferences.length === 0) return rejected('missing-arabic-legal-reference');
      if (!sameArticleSet(arabicReferences, sourceArticleNumbers)) return rejected('arabic-legal-reference-mismatch');
    }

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
