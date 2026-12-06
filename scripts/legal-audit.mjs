#!/usr/bin/env node
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {LEGAL_KNOWLEDGE_BASE} from '../src/legal-knowledge-base.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPORT = path.resolve(__dirname, '../docs/legal-audit-report.md');
export const LEGAL_AUDIT_THRESHOLD = 0.8;
const STOP_WORDS = new Set([
  'a', 'ad', 'al', 'alla', 'alle', 'allo', 'ai', 'agli', 'anche', 'che', 'chi', 'come', 'con',
  'da', 'dal', 'dalla', 'dalle', 'dei', 'del', 'della', 'delle', 'di', 'e', 'ed', 'gli', 'i',
  'il', 'in', 'la', 'le', 'lo', 'ma', 'nei', 'nelle', 'o', 'per', 'qual', 'quale', 'quando',
  'si', 'su', 'un', 'una', 'uno', 'nel', 'nella', 'nelle', 'sul', 'sulla', 'delle', 'dell',
  'dallo', 'dai', 'dagli', 'delle', 'degli', 'delle', 'questa', 'questo', 'quello', 'sono',
  'essere', 'essendo', 'viene', 'vengono', 'deve', 'devono', 'può', 'possono', 'non', 'che',
  'the', 'and', 'or', 'for', 'of', 'to', 'with', 'from', 'by', 'is', 'are', 'in', 'on'
]);
const ALLOWED_HOSTS = new Set([
  'aci.gov.it', 'www.aci.gov.it', 'aci.it', 'www.aci.it',
  'normattiva.it', 'www.normattiva.it',
  'gazzettaufficiale.it', 'www.gazzettaufficiale.it',
  'mit.gov.it', 'www.mit.gov.it'
]);

function decodeHtmlEntities(value) {
  const named = {
    amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ',
    ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“',
    egrave: 'è', eacute: 'é', agrave: 'à', igrave: 'ì', ograve: 'ò', ugrave: 'ù',
    Egrave: 'È', Eacute: 'É', Agrave: 'À', Igrave: 'Ì', Ograve: 'Ò', Ugrave: 'Ù'
  };
  return String(value).replace(/&(#x[\da-f]+|#\d+|[a-z]+);/giu, (whole, entity) => {
    if (entity[0] === '#') {
      const hex = entity[1]?.toLowerCase() === 'x';
      const codePoint = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
      try { return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : whole; } catch { return whole; }
    }
    return named[entity] ?? named[entity.toLowerCase()] ?? whole;
  });
}

function stripHtml(html) {
  return decodeHtmlEntities(String(html)
    .replace(/<!--[\s\S]*?-->/gu, ' ')
    .replace(/<(script|style|template|noscript|svg|nav|footer|header|form|aside|iframe)\b[^>]*>[\s\S]*?<\/\1\s*>/giu, ' ')
    .replace(/<(br|hr)\b[^>]*>/giu, ' ')
    .replace(/<\/(p|div|li|h[1-6]|section|article|main|tr|td|th)\s*>/giu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim());
}

/** Extracts visible text, preferring the largest semantic main/article region. */
export function extractOfficialText(html) {
  const source = String(html ?? '');
  if (!source.trim()) return '';
  const regions = [...source.matchAll(/<(main|article)\b[^>]*>[\s\S]*?<\/\1\s*>/giu)].map(match => match[0]);
  const candidates = regions.length ? regions : [source];
  const extracted = candidates.map(stripHtml).filter(Boolean).sort((a, b) => b.length - a.length);
  const best = extracted[0] ?? '';
  return best.length >= 40 ? best : stripHtml(source);
}

export function normalizeLegalText(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[’‘`]/gu, "'")
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
}

export function legalTokens(value) {
  return [...new Set(normalizeLegalText(value).split(' ').filter(token =>
    token && !STOP_WORDS.has(token) && (token.length >= 3 || /^\d+$/u.test(token))
  ))];
}

export function calculateCoverage(candidateText, officialText) {
  const expectedTokens = legalTokens(candidateText);
  const sourceTokens = new Set(legalTokens(officialText));
  const matchedTokens = expectedTokens.filter(token => sourceTokens.has(token));
  const missingTokens = expectedTokens.filter(token => !sourceTokens.has(token));
  const coverage = expectedTokens.length ? matchedTokens.length / expectedTokens.length : 0;
  return {coverage, expectedTokens, matchedTokens, missingTokens};
}

export function statusForCoverage(coverage) {
  return Number(coverage) >= LEGAL_AUDIT_THRESHOLD ? 'مطابقة' : 'اختلاف';
}

function officialHttpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && ALLOWED_HOSTS.has(url.hostname.toLowerCase());
  } catch { return false; }
}

async function retrieveSource(url, fetchImpl, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    let currentUrl = url;
    for (let redirects = 0; redirects <= 3; redirects += 1) {
      if (!officialHttpsUrl(currentUrl)) {
        return {ok: false, httpStatus: 0, text: '', error: 'تحويل خارج نطاق HTTPS رسمي مسموح'};
      }
      const response = await fetchImpl(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        headers: {'user-agent': 'PatenteB-LegalAudit/1.0 (+official-source-text-check)'},
        signal: controller.signal
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers?.get?.('location');
        if (!location) return {ok: false, httpStatus: response.status, text: '', error: 'تحويل رسمي بلا وجهة قابلة للقراءة'};
        if (redirects === 3) return {ok: false, httpStatus: response.status, text: '', error: 'تجاوز حد التحويلات الرسمية'};
        const nextUrl = new URL(location, currentUrl).href;
        if (!officialHttpsUrl(nextUrl)) return {ok: false, httpStatus: response.status, text: '', error: 'رفض تحويل خارج نطاق HTTPS رسمي مسموح'};
        currentUrl = nextUrl;
        continue;
      }
      if (!response.ok) return {ok: false, httpStatus: response.status, text: '', error: `HTTP ${response.status}`};
      const raw = await response.text();
      const text = extractOfficialText(raw);
      return {ok: true, httpStatus: response.status, text, error: text ? '' : 'لم يُستخرج نص قابل للمقارنة', finalUrl: currentUrl};
    }
    return {ok: false, httpStatus: 0, text: '', error: 'تعذر إكمال التحويل الرسمي'};
  } catch (error) {
    return {ok: false, httpStatus: 0, text: '', error: error?.name === 'AbortError' ? 'انتهت مهلة المصدر' : String(error?.message ?? error)};
  } finally {
    clearTimeout(timer);
  }
}

/** Audits one entry. fetchImpl/cache are injectable for deterministic tests. */
export async function auditEntry(entry, {fetchImpl = globalThis.fetch, timeoutMs = 15000, cache = new Map()} = {}) {
  const sources = Array.isArray(entry?.sources) ? entry.sources : [];
  const attempts = [];
  let best = null;
  for (const source of sources) {
    const url = String(source?.url ?? '');
    if (!officialHttpsUrl(url)) {
      attempts.push({url, name: source?.name ?? '', reference: source?.reference ?? '', httpStatus: 0, extractedChars: 0, coverage: null, error: 'المصدر ليس HTTPS على نطاق رسمي مسموح'});
      continue;
    }
    let page = cache.get(url);
    if (!page) {
      page = retrieveSource(url, fetchImpl, timeoutMs);
      cache.set(url, page);
    }
    const retrieved = await page;
    if (!retrieved.ok || !retrieved.text) {
      attempts.push({url, name: source?.name ?? '', reference: source?.reference ?? '', httpStatus: retrieved.httpStatus, extractedChars: retrieved.text.length, coverage: null, error: retrieved.error});
      continue;
    }
    const comparison = calculateCoverage(entry.textIt, retrieved.text);
    const attempt = {url: retrieved.finalUrl ?? url, name: source?.name ?? '', reference: source?.reference ?? '', httpStatus: retrieved.httpStatus, extractedChars: retrieved.text.length, ...comparison, error: ''};
    attempts.push(attempt);
    if (!best || attempt.coverage > best.coverage) best = attempt;
    if (attempt.coverage >= LEGAL_AUDIT_THRESHOLD) break;
  }
  const status = best ? statusForCoverage(best.coverage) : 'تعذر التحقق';
  return {
    id: entry?.id ?? null,
    topic: entry?.topic ?? '',
    article: entry?.article ?? '',
    status,
    coverage: best?.coverage ?? null,
    httpStatus: best?.httpStatus ?? attempts.find(item => item.httpStatus)?.httpStatus ?? 0,
    extractedChars: best?.extractedChars ?? 0,
    sourceUrl: best?.url ?? attempts.find(item => item.url)?.url ?? '',
    sourceName: best?.name ?? attempts.find(item => item.name)?.name ?? '',
    missingTokens: best?.missingTokens ?? [],
    attempts
  };
}

async function mapLimit(items, concurrency, worker) {
  const results = new Array(items.length);
  let next = 0;
  const runners = Array.from({length: Math.min(concurrency, items.length)}, async () => {
    while (true) {
      const index = next++;
      if (index >= items.length) return;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

export function renderAuditReport(results, generatedAt = new Date()) {
  const counts = {'مطابقة': 0, 'اختلاف': 0, 'تعذر التحقق': 0};
  for (const result of results) counts[result.status] = (counts[result.status] ?? 0) + 1;
  const date = generatedAt.toISOString().slice(0, 10);
  const rows = results.map(result => {
    const coverage = result.coverage === null ? '—' : `${(result.coverage * 100).toFixed(1)}%`;
    const source = result.sourceUrl ? `[${result.sourceName || 'المصدر'}](${result.sourceUrl})` : '—';
    const missing = result.missingTokens?.length ? result.missingTokens.slice(0, 8).join(', ') : '—';
    const escaped = String(result.topic).replaceAll('|', '\\|');
    return `| ${result.id ?? '—'} | ${escaped} | ${result.article || '—'} | **${result.status}** | ${coverage} | ${result.httpStatus || '—'} | ${source} | ${missing} |`;
  });
  return [
    '# تقرير التدقيق النصي الآلي للمصادر القانونية',
    '',
    `تاريخ إنشاء التقرير: ${date}.`,
    '',
    `- عدد السجلات: ${results.length}.`,
    `- مطابقة: ${counts['مطابقة']}; اختلاف: ${counts['اختلاف']}; تعذر التحقق: ${counts['تعذر التحقق']}.`,
    '- حد المطابقة: تغطية **80%** على الأقل من الرموز القانونية المميزة في textIt بعد توحيد التشكيل وعلامات الترقيم.',
    '',
    '> هذا اختبار آلي لتداخل الكلمات، وليس مراجعة قانونية أو اختبارًا للمعنى أو لصحة الترجمة العربية أو لنفاذ القانون. «مطابقة» تعني أن 80% على الأقل من كلمات النص الإيطالي المميزة وُجدت حرفيًا بعد التطبيع في نص صفحة مصدر رسمي جرى جلبها؛ ولا تثبت أن الإجابة كاملة أو صحيحة قانونيًا. راجع كل اختلاف وكل صفحة يتعذر استخراجها يدويًا قبل اعتماد المحتوى.',
    '',
    '| ID | الموضوع | المرجع | النتيجة | تغطية الكلمات | HTTP | المصدر | كلمات غير موجودة (أول 8) |',
    '|---:|---|---|---|---:|---:|---|---|',
    ...rows,
    '',
    'تعتمد النتيجة على النص المتاح عند تشغيل السكريبت. قد يتعذر التحقق بسبب الشبكة أو الحجب أو تغيّر بنية الصفحة أو المحتوى الديناميكي أو PDF. لا يرسل السكريبت بيانات مستخدم؛ يطلب صفحات المصادر الرسمية عبر HTTPS فقط.',
    ''
  ].join('\n');
}

export async function auditDatabase(entries = LEGAL_KNOWLEDGE_BASE, options = {}) {
  const concurrency = Math.max(1, Math.min(6, Number(options.concurrency ?? process.env.LEGAL_AUDIT_CONCURRENCY) || 4));
  const cache = options.cache ?? new Map();
  return mapLimit(entries, concurrency, entry => auditEntry(entry, {...options, cache}));
}

async function main() {
  const reportPath = path.resolve(process.argv[2] || DEFAULT_REPORT);
  const results = await auditDatabase(LEGAL_KNOWLEDGE_BASE, {
    timeoutMs: Math.max(1000, Number(process.env.LEGAL_AUDIT_TIMEOUT_MS) || 15000),
    concurrency: Number(process.env.LEGAL_AUDIT_CONCURRENCY) || 4
  });
  await fs.mkdir(path.dirname(reportPath), {recursive: true});
  await fs.writeFile(reportPath, renderAuditReport(results), 'utf8');
  const summary = results.reduce((counts, result) => ({...counts, [result.status]: (counts[result.status] ?? 0) + 1}), {});
  console.log(`Legal text audit report: ${reportPath}`);
  console.log(JSON.stringify({total: results.length, ...summary}, null, 2));
  for (const result of results) {
    console.log(`${result.id}\t${result.status}\t${result.coverage === null ? '—' : (result.coverage * 100).toFixed(1) + '%'}\t${result.httpStatus || '—'}\t${result.topic}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(`Legal audit failed: ${error?.stack || error}`);
    process.exitCode = 1;
  });
}
