import legalEntries from '../public/assets/local_legal_database.json' with {type: 'json'};

export const LOCAL_LEGAL_DATABASE = legalEntries;
const ARABIC_MARKS = /[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed]/gu;
const ARABIC_WORD = /^[\u0621-\u064a]+$/u;
const STOP_WORDS = new Set([
  'ما', 'ماذا', 'هل', 'هي', 'هو', 'من', 'في', 'على', 'علي', 'الى', 'عن', 'لمن', 'عند', 'ماهو',
  'a', 'ad', 'al', 'alla', 'alle', 'allo', 'ai', 'agli', 'anche', 'che', 'chi', 'come',
  'con', 'da', 'dal', 'dalla', 'dalle', 'dei', 'del', 'della', 'delle', 'di', 'e', 'gli',
  'i', 'il', 'in', 'la', 'le', 'lo', 'ma', 'nei', 'nelle', 'o', 'per', 'qual', 'quale',
  'quando', 'si', 'su', 'un', 'una', 'uno'
]);
const REQUIRED_STRINGS = ['question_it', 'question_ar', 'answer_it', 'answer_ar', 'category'];

function isValidEntry(entry, ids) {
  if (!entry || !Number.isSafeInteger(entry.id) || entry.id < 1 || ids.has(entry.id)) return false;
  if (!Array.isArray(entry.keywords) || !entry.keywords.length || entry.keywords.some(value => typeof value !== 'string' || !value.trim())) return false;
  if (REQUIRED_STRINGS.some(key => typeof entry[key] !== 'string' || !entry[key].trim())) return false;
  if (!Array.isArray(entry.required_signal_groups) || entry.required_signal_groups.length < 2 || entry.required_signal_groups.some(group =>
    !Array.isArray(group) || !group.length || group.some(value => typeof value !== 'string' || !value.trim())
  )) return false;
  if (!Array.isArray(entry.sources) || !entry.sources.length || entry.sources.some(source =>
    !source || typeof source.name !== 'string' || !source.name.trim() ||
    typeof source.reference !== 'string' || !source.reference.trim() ||
    typeof source.url !== 'string' || !/^https:\/\/(?:www\.normattiva\.it|aci\.gov\.it)\//u.test(source.url)
  )) return false;
  ids.add(entry.id);
  return true;
}

const ids = new Set();
if (!Array.isArray(LOCAL_LEGAL_DATABASE) || !LOCAL_LEGAL_DATABASE.length ||
    LOCAL_LEGAL_DATABASE.some(entry => !isValidEntry(entry, ids))) {
  throw new Error('The bundled local legal database failed validation.');
}

function normalizeWord(value) {
  let word = String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\u0640/gu, '')
    .replace(ARABIC_MARKS, '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[أإآٱ]/gu, 'ا')
    .replace(/ى/gu, 'ي')
    .replace(/ة/gu, 'ه');
  if (ARABIC_WORD.test(word)) {
    word = word.replace(/^(?:و|ف)?ال(?=.{2,}$)/u, '');
  }
  return word;
}

export function normalizeLegalQuery(value) {
  if (typeof value !== 'string') return [];
  return [...new Set(value
    .normalize('NFKC')
    .toLowerCase()
    .replace(ARABIC_MARKS, '')
    .replace(/[’‘]/gu, "'")
    .split(/[^\p{L}\p{N}]+/u)
    .map(normalizeWord)
    .filter(word => word && !STOP_WORDS.has(word)))];
}

function searchableTokens(entry) {
  return {
    keywords: new Set(entry.keywords.flatMap(normalizeLegalQuery)),
    question: new Set(normalizeLegalQuery(`${entry.question_ar} ${entry.question_it}`))
  };
}

function satisfiesRequiredSignals(entry, terms) {
  const query = new Set(terms);
  return entry.required_signal_groups.every(group =>
    group.flatMap(normalizeLegalQuery).some(term => query.has(term))
  );
}

const INDEX = LOCAL_LEGAL_DATABASE.map(entry => ({entry, ...searchableTokens(entry)}));

export function searchLocalLegal(query) {
  const terms = normalizeLegalQuery(query);
  if (!terms.length) return [];
  return INDEX.map(({entry, keywords, question}) => {
    let score = 0;
    let keywordMatches = 0;
    for (const term of terms) {
      if (keywords.has(term)) {
        score += 5;
        keywordMatches += 1;
      } else if (question.has(term)) {
        score += 1;
      }
    }
    return {entry, score, keywordMatches};
  })
    .filter(result => result.score > 0 && satisfiesRequiredSignals(result.entry, terms))
    .sort((left, right) => right.score - left.score || left.entry.id - right.entry.id);
}

export function findLocalLegalAnswer(query) {
  const matches = searchLocalLegal(query);
  if (!matches.length) return null;
  if (matches.length > 1 && matches[0].score === matches[1].score) return null;
  return matches[0].entry;
}
