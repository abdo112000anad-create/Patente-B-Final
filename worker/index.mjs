import roadCodeSummary from "../public/assets/codice_strada_summary.txt";

const PROJECT_NUMBER = "268043467624";
const APP_CHECK_ISSUER = `https://firebaseappcheck.googleapis.com/${PROJECT_NUMBER}`;
const APP_CHECK_AUDIENCE = `projects/${PROJECT_NUMBER}`;
const APP_CHECK_JWKS_URL = "https://firebaseappcheck.googleapis.com/v1/jwks";
const FIREBASE_AUTH_JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const BODY_LIMIT = 4096;
const UPSTREAM_TIMEOUT_MS = 10_000;
const GLOBAL_PER_MINUTE = 20;
const GLOBAL_PER_DAY = 100;
const CLIENT_PER_MINUTE = 3;
const CLIENT_PER_DAY = 20;
const encoder = new TextEncoder();
const jwksCache = new Map();

const json = (status, value, headers = {}) => new Response(JSON.stringify(value), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
});
function allowedOrigins(env) {
  const value = env?.ALLOWED_ORIGINS ?? env?.ALLOWED_ORIGIN ?? "";
  return typeof value === "string" ? value.split(",").map(item => item.trim()).filter(Boolean) : [];
}
function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  const allowed = allowedOrigins(env);
  if (!origin || !allowed.includes(origin)) return {};
  return {
    "access-control-allow-origin": origin,
    "vary": "Origin",
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "Authorization, Content-Type, X-Firebase-AppCheck",
    "access-control-max-age": "600",
  };
}
function b64urlDecode(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("invalid token");
  const s = value.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(s + "=".repeat((4 - s.length % 4) % 4));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
function decodeJson(part) {
  return JSON.parse(new TextDecoder().decode(b64urlDecode(part)));
}
async function getJwks(fetcher, now, url) {
  const cached = jwksCache.get(url);
  if (cached && now < cached.expiresAt) return cached.keys;
  const response = await fetcher(url, { headers: { accept: "application/json" } });
  if (!response.ok) throw new Error("JWKS unavailable");
  const body = await response.json();
  if (!Array.isArray(body.keys) || body.keys.length === 0) throw new Error("JWKS invalid");
  // Cache separately by issuer; on any fetch/verification failure, deny the request.
  jwksCache.set(url, { keys: body.keys, expiresAt: now + 5 * 60_000 });
  return body.keys;
}
function validJwtTimeClaims(claims, now) {
  const nowSec = Math.floor(now / 1000);
  return Number.isFinite(claims.exp) && claims.exp > nowSec
    && Number.isFinite(claims.iat) && claims.iat <= nowSec + 60;
}
async function verifyRs256Jwt(token, jwksUrl, fetcher, now) {
  if (!token || typeof token !== "string" || token.length > 8192) return null;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const header = decodeJson(parts[0]);
    const claims = decodeJson(parts[1]);
    if (header.alg !== "RS256" || header.typ !== "JWT" || typeof header.kid !== "string") return null;
    const jwks = await getJwks(fetcher, now, jwksUrl);
    const jwk = jwks.find(k => k.kid === header.kid && k.kty === "RSA" && (!k.alg || k.alg === "RS256") && (!k.use || k.use === "sig"));
    if (!jwk) return null;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const data = encoder.encode(`${parts[0]}.${parts[1]}`);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlDecode(parts[2]), data) ? claims : null;
  } catch {
    return null;
  }
}
export async function verifyAppCheck(token, env, fetcher = fetch, now = Date.now()) {
  const claims = await verifyRs256Jwt(token, APP_CHECK_JWKS_URL, fetcher, now);
  if (!claims || !validJwtTimeClaims(claims, now)) return null;
  if (claims.iss !== APP_CHECK_ISSUER || !(claims.aud === APP_CHECK_AUDIENCE || (Array.isArray(claims.aud) && claims.aud.includes(APP_CHECK_AUDIENCE)))) return null;
  const expectedAppId = env?.APP_CHECK_APP_ID;
  if (!expectedAppId || claims.sub !== expectedAppId || (claims.app_id !== undefined && claims.app_id !== expectedAppId)) return null;
  return claims;
}
export async function verifyFirebaseIdToken(token, env, fetcher = fetch, now = Date.now()) {
  const projectId = env?.FIREBASE_PROJECT_ID;
  if (!projectId || typeof projectId !== "string" || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)) return null;
  const claims = await verifyRs256Jwt(token, FIREBASE_AUTH_JWKS_URL, fetcher, now);
  if (!claims || !validJwtTimeClaims(claims, now)) return null;
  const uid = claims.sub;
  if (claims.iss !== `https://securetoken.google.com/${projectId}` || claims.aud !== projectId) return null;
  if (typeof uid !== "string" || !uid.trim() || uid.length > 128 || (claims.user_id !== undefined && claims.user_id !== uid)) return null;
  const nowSec = Math.floor(now / 1000);
  if (!Number.isFinite(claims.auth_time) || claims.auth_time > nowSec + 60 || claims.auth_time > claims.iat
    || claims.exp <= claims.iat || claims.exp - claims.iat > 3_660) return null;
  return claims;
}
async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, "0")).join("");
}
async function takeQuota(env, userId, now = Date.now()) {
  if (!env.RATE_LIMITER || typeof env.RATE_LIMITER.idFromName !== "function") return false;
  try {
    const id = env.RATE_LIMITER.idFromName("shared-quota-v1");
    const stub = env.RATE_LIMITER.get(id);
    const res = await stub.fetch("https://quota.internal/check", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ client: await sha256(userId), at: now }),
    });
    if (!res.ok) return false;
    return (await res.json()).allowed === true;
  } catch {
    return false;
  }
}

export class QuotaDurableObject {
  constructor(state) {
    this.state = state;
    this.sql = state.storage.sql;
    this.sql.exec("CREATE TABLE IF NOT EXISTS quota (scope TEXT NOT NULL, bucket INTEGER NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(scope, bucket))");
  }
  async fetch(request) {
    if (request.method !== "POST") return new Response("", { status: 405 });
    try {
      const input = await request.json();
      if (typeof input.client !== "string" || !/^[a-f0-9]{64}$/.test(input.client) || !Number.isSafeInteger(input.at)) return new Response("", { status: 400 });
      const minute = Math.floor(input.at / 60_000);
      const day = Math.floor(input.at / 86_400_000);
      // Read first so rejected attempts never consume SQLite write quota. Single DO
      // instance serializes requests; store only hashed user identifiers.
      const read = (scope, bucket) => this.sql.exec("SELECT count FROM quota WHERE scope=? AND bucket=?", scope, bucket).toArray()[0]?.count ?? 0;
      const scopes = [["global-minute", minute], ["global-day", day], [`client-minute:${input.client}`, minute], [`client-day:${input.client}`, day]];
      const counts = scopes.map(([scope, bucket]) => read(scope, bucket));
      if (counts[0] >= GLOBAL_PER_MINUTE || counts[1] >= GLOBAL_PER_DAY || counts[2] >= CLIENT_PER_MINUTE || counts[3] >= CLIENT_PER_DAY) {
        return Response.json({ allowed: false });
      }
      this.sql.exec("DELETE FROM quota WHERE (scope LIKE '%minute%' AND bucket < ?) OR (scope LIKE '%day%' AND bucket < ?)", minute - 1440, day - 1);
      for (const [scope, bucket] of scopes) this.sql.exec("INSERT INTO quota(scope,bucket,count) VALUES(?,?,1) ON CONFLICT(scope,bucket) DO UPDATE SET count=count+1", scope, bucket);
      return Response.json({ allowed: true });
    } catch {
      return new Response("", { status: 503 });
    }
  }
}

async function readQuestion(request) {
  const type = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (type !== "application/json") return null;
  const length = Number(request.headers.get("content-length") || 0);
  if (length > BODY_LIMIT) return null;
  if (!request.body) return null;
  let raw = "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  try {
    let bytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > BODY_LIMIT) {
        try { await reader.cancel(); } catch {}
        return null;
      }
      raw += decoder.decode(value, { stream: true });
    }
    raw += decoder.decode();
  } catch {
    try { await reader.cancel(); } catch {}
    return null;
  }
  try {
    const value = JSON.parse(raw);
    if (!value || typeof value !== "object" || Array.isArray(value) || typeof value.question !== "string") return null;
    const question = value.question.trim();
    if ([...question].length < 1 || [...question].length > 200) return null;
    return question;
  } catch { return null; }
}
function systemPrompt() {
  return `أنت مساعد تعليمي لقواعد المرور الإيطالية. أجب بالعربية أو الإيطالية بحسب لغة السؤال، بإيجاز ودقة. استخدم الملخص أدناه بوصفه مرجعًا تعليميًا لا نصًا قانونيًا كاملاً. لا تخترع مواد أو أرقامًا أو استثناءات، ولا تقدم استشارة قانونية. عند السؤال عن تعديل حديث أو حالة شخصية لا يمكنك تأكيدها، صرّح بذلك وأحل إلى Normattiva أو جهة مختصة.\n\n${roadCodeSummary}`;
}
async function groq(env, question, fetcher, signal) {
  const apiKey = env?.GROQ_API_KEY;
  const model = env?.GROQ_MODEL;
  if (typeof apiKey !== "string" || !apiKey.trim() || typeof model !== "string" || !/^[A-Za-z0-9._-]{1,100}$/.test(model)) return null;
  let response;
  try {
    response = await fetcher("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        messages: [{ role: "system", content: systemPrompt() }, { role: "user", content: question }],
        temperature: 0.2,
        max_tokens: 700,
      }),
      signal,
    });
  } catch { return null; }
  if (!response.ok) return null;
  try {
    const data = await response.json();
    const answer = data?.choices?.[0]?.message?.content;
    return typeof answer === "string" && answer.trim() && [...answer.trim()].length <= 4000
      ? { answer: answer.trim() }
      : null;
  } catch { return null; }
}
function hasGroqConfiguration(env) {
  return typeof env?.GROQ_API_KEY === "string" && !!env.GROQ_API_KEY.trim()
    && typeof env?.GROQ_MODEL === "string" && /^[A-Za-z0-9._-]{1,100}$/.test(env.GROQ_MODEL);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = corsHeaders(request, env);
    if (url.pathname !== "/ask" || url.search) return json(404, { error: "المسار غير موجود." }, cors);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "POST") return json(405, { error: "الطريقة غير مدعومة." }, cors);
    if (!env || !hasGroqConfiguration(env)
      || !env.APP_CHECK_APP_ID || !env.FIREBASE_PROJECT_ID || !env.RATE_LIMITER) {
      return json(503, { error: "الخدمة غير متاحة." }, cors);
    }
    const question = await readQuestion(request);
    if (!question) return json(400, { error: "طلب غير صالح." }, cors);
    const authorization = request.headers.get("Authorization") || "";
    const match = /^Bearer ([A-Za-z0-9._-]+)$/.exec(authorization);
    const userClaims = match ? await verifyFirebaseIdToken(match[1], env) : null;
    if (!userClaims) return json(401, { error: "يلزم تسجيل دخول صالح." }, cors);
    const token = request.headers.get("X-Firebase-AppCheck");
    const appClaims = await verifyAppCheck(token, env);
    if (!appClaims) return json(401, { error: "التحقق من التطبيق غير صالح." }, cors);
    if (!(await takeQuota(env, userClaims.sub))) return json(429, { error: "تعذر معالجة الطلب الآن." }, cors);
    const controller = new AbortController();
    const abortFromClient = () => controller.abort(request.signal.reason);
    if (request.signal.aborted) abortFromClient();
    else request.signal.addEventListener("abort", abortFromClient, { once: true });
    const timer = setTimeout(() => controller.abort(new Error("upstream timeout")), UPSTREAM_TIMEOUT_MS);
    let result;
    try {
      result = await groq(env, question, fetch, controller.signal);
    }
    finally {
      clearTimeout(timer);
      request.signal.removeEventListener("abort", abortFromClient);
    }
    if (!result) return json(502, { error: "تعذر إكمال الطلب." }, cors);
    return json(200, result, cors);
  },
};
