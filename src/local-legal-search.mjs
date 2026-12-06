import legalEntries from '../public/assets/local_legal_database.json' with {type: 'json'};

export const LOCAL_LEGAL_DATABASE = legalEntries;
export const MINIMUM_QUERY_COVERAGE = 0.6;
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
const REQUIRED_TOPIC_FIELDS = ['topic', 'article', 'textIt', 'textAr', 'translationStatus'];
const OFFICIAL_SOURCE_URL = /^https:\/\/(?:www\.)?(?:normattiva\.it|aci\.gov\.it|aci\.it|gazzettaufficiale\.it|mit\.gov\.it)\//u;

function isValidEntry(entry, ids) {
  if (!entry || !Number.isSafeInteger(entry.id) || entry.id < 1 || ids.has(entry.id)) return false;
  if (!Array.isArray(entry.keywords) || !entry.keywords.length || entry.keywords.some(value => typeof value !== 'string' || !value.trim())) return false;
  if (REQUIRED_STRINGS.some(key => typeof entry[key] !== 'string' || !entry[key].trim())) return false;
  if (REQUIRED_TOPIC_FIELDS.some(key => typeof entry[key] !== 'string' || !entry[key].trim())) return false;
  if (!Array.isArray(entry.required_signal_groups) || entry.required_signal_groups.length < 2 || entry.required_signal_groups.some(group =>
    !Array.isArray(group) || !group.length || group.some(value => typeof value !== 'string' || !value.trim())
  )) return false;
  if (!Array.isArray(entry.sources) || !entry.sources.length || entry.sources.some(source =>
    !source || typeof source.name !== 'string' || !source.name.trim() ||
    typeof source.reference !== 'string' || !source.reference.trim() ||
    typeof source.url !== 'string' || !OFFICIAL_SOURCE_URL.test(source.url)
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

export function levenshteinDistance(left, right) {
  const a = String(left ?? '');
  const b = String(right ?? '');
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let previous = Array.from({length: b.length + 1}, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
    previous = current;
  }
  return previous[b.length];
}

function tokenMatchQuality(queryToken, candidateToken) {
  if (queryToken === candidateToken) return 1;
  const longest = Math.max(queryToken.length, candidateToken.length);
  if (longest < 4 || Math.abs(queryToken.length - candidateToken.length) > 2) return 0;
  const distance = levenshteinDistance(queryToken, candidateToken);
  const allowedDistance = Math.max(1, Math.floor(longest * 0.25));
  return distance <= allowedDistance ? 1 - distance / longest : 0;
}

function bestTokenMatch(queryToken, candidates) {
  let best = 0;
  for (const candidate of candidates) {
    best = Math.max(best, tokenMatchQuality(queryToken, candidate));
    if (best === 1) break;
  }
  return best;
}

function searchableTokens(entry) {
  return {
    keywords: new Set(entry.keywords.flatMap(normalizeLegalQuery)),
    question: new Set(normalizeLegalQuery(`${entry.question_ar} ${entry.question_it}`)),
    signals: entry.required_signal_groups.map(group => new Set(group.flatMap(normalizeLegalQuery)))
  };
}

function satisfiesRequiredSignals(signals, terms) {
  return signals.every(group => terms.some(queryToken => bestTokenMatch(queryToken, group) > 0));
}

const INDEX = LOCAL_LEGAL_DATABASE.map(entry => ({entry, ...searchableTokens(entry)}));

export function searchLocalLegal(query) {
  const terms = normalizeLegalQuery(query);
  if (!terms.length) return [];
  return INDEX.map(({entry, keywords, question, signals}) => {
    let score = 0;
    let keywordMatches = 0;
    let coveredTerms = 0;
    for (const term of terms) {
      const keywordQuality = bestTokenMatch(term, keywords);
      const questionQuality = bestTokenMatch(term, question);
      if (Math.max(keywordQuality, questionQuality) > 0) coveredTerms += 1;
      if (keywordQuality === 1) {
        score += 5;
        keywordMatches += 1;
      } else if (keywordQuality > 0) {
        score += 3 * keywordQuality;
        keywordMatches += 1;
      }
      if (questionQuality > 0) score += questionQuality;
    }
    const queryCoverage = coveredTerms / terms.length;
    return {entry, score, keywordMatches, queryCoverage, signals};
  })
    .filter(result => result.score > 0 && result.queryCoverage >= MINIMUM_QUERY_COVERAGE && satisfiesRequiredSignals(result.signals, terms))
    .sort((left, right) => right.score - left.score || left.entry.id - right.entry.id);
}

export function findLocalLegalAnswer(query) {
  const matches = searchLocalLegal(query);
  if (!matches.length) return null;
  if (matches.length > 1 && matches[0].score === matches[1].score) return null;
  return matches[0].entry;
}
