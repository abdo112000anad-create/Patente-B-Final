import roadCodeSummary from "../public/assets/codice_strada_summary.txt";

const PROJECT_NUMBER = "268043467624";
const ISSUER = `https://firebaseappcheck.googleapis.com/${PROJECT_NUMBER}`;
const AUDIENCE = `projects/${PROJECT_NUMBER}`;
const JWKS_URL = "https://firebaseappcheck.googleapis.com/v1/jwks";
const MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite"];
const BODY_LIMIT = 4096;
const UPSTREAM_TIMEOUT_MS = 10_000;
const GLOBAL_PER_MINUTE = 20;
const GLOBAL_PER_DAY = 100;
const CLIENT_PER_MINUTE = 3;
const CLIENT_PER_DAY = 20;
const encoder = new TextEncoder();
let jwksCache;
let jwksExpiry = 0;

const json = (status, value, headers = {}) => new Response(JSON.stringify(value), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
});
function corsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  const allowed = env?.ALLOWED_ORIGIN;
  if (!origin || !allowed || origin !== allowed) return {};
  return { "access-control-allow-origin": allowed, "vary": "Origin", "access-control-allow-methods": "POST, OPTIONS", "access-control-allow-headers": "Content-Type, X-Firebase-AppCheck", "access-control-max-age": "600" };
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
async function getJwks(fetcher, now) {
  if (jwksCache && now < jwksExpiry) return jwksCache;
  const response = await fetcher(JWKS_URL, { headers: { accept: "application/json" } });
  if (!response.ok) throw new Error("JWKS unavailable");
  const body = await response.json();
  if (!Array.isArray(body.keys) || body.keys.length === 0) throw new Error("JWKS invalid");
  // Cache only briefly; on any failure verification fails closed.
  jwksCache = body.keys;
  jwksExpiry = now + 5 * 60_000;
  return jwksCache;
}
export async function verifyAppCheck(token, env, fetcher = fetch, now = Date.now()) {
  if (!token || typeof token !== "string" || token.length > 8192) return null;
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const header = decodeJson(parts[0]);
    const claims = decodeJson(parts[1]);
    if (header.alg !== "RS256" || header.typ !== "JWT" || typeof header.kid !== "string") return null;
    if (claims.iss !== ISSUER || !(claims.aud === AUDIENCE || (Array.isArray(claims.aud) && claims.aud.includes(AUDIENCE)))) return null;
    const nowSec = Math.floor(now / 1000);
    if (!Number.isFinite(claims.exp) || claims.exp <= nowSec || !Number.isFinite(claims.iat) || claims.iat > nowSec + 60) return null;
    // Firebase App Check identifies the registered app in `sub`; accept `app_id` only
    // as a redundant matching claim when present, never as a substitute for `sub`.
    const expectedAppId = env.APP_CHECK_APP_ID;
    if (!expectedAppId || claims.sub !== expectedAppId || (claims.app_id !== undefined && claims.app_id !== expectedAppId)) return null;
    const jwks = await getJwks(fetcher, now);
    const jwk = jwks.find(k => k.kid === header.kid && k.kty === "RSA" && (!k.alg || k.alg === "RS256") && (!k.use || k.use === "sig"));
    if (!jwk) return null;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const data = encoder.encode(`${parts[0]}.${parts[1]}`);
    const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlDecode(parts[2]), data);
    return valid ? claims : null;
  } catch {
    return null;
  }
}
async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, "0")).join("");
}
async function takeQuota(env, clientId, now = Date.now()) {
  if (!env.RATE_LIMITER || typeof env.RATE_LIMITER.idFromName !== "function") return false;
  try {
    const id = env.RATE_LIMITER.idFromName("shared-quota-v1");
    const stub = env.RATE_LIMITER.get(id);
    const res = await stub.fetch("https://quota.internal/check", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ client: await sha256(clientId), at: now }),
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
      // instance serializes requests; store only hashed client identifiers.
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
async function gemini(env, question, fetcher, signal) {
  const system = `أنت مساعد تعليمي لقواعد المرور الإيطالية. أجب بالعربية أو الإيطالية بحسب لغة السؤال، بإيجاز ودقة. استخدم الملخص أدناه بوصفه مرجعًا تعليميًا لا نصًا قانونيًا كاملاً. لا تخترع مواد أو أرقامًا أو استثناءات، ولا تقدم استشارة قانونية. عند السؤال عن تعديل حديث أو حالة شخصية لا يمكنك تأكيدها، صرّح بذلك وأحل إلى Normattiva أو جهة مختصة.\n\n${roadCodeSummary}`;
  const payload = { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: "user", parts: [{ text: question }] }], generationConfig: { temperature: 0.2, maxOutputTokens: 700 } };
  for (let i = 0; i < MODELS.length; i++) {
    let response;
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODELS[i]}:generateContent`;
      response = await fetcher(url, { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY }, body: JSON.stringify(payload), signal });
    } catch { return null; }
    if (response.status === 429 && i === 0) continue;
    if (!response.ok) return null;
    try {
      const data = await response.json();
      const answer = data?.candidates?.[0]?.content?.parts?.map(p => typeof p.text === "string" ? p.text : "").join("").trim();
      return answer ? { answer } : null;
    } catch { return null; }
  }
  return null;
}

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request, env);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "POST") return json(405, { error: "الطريقة غير مدعومة." }, cors);
    if (!env || typeof env.GEMINI_API_KEY !== "string" || !env.GEMINI_API_KEY.trim() || !env.APP_CHECK_APP_ID || !env.RATE_LIMITER) return json(503, { error: "الخدمة غير متاحة." }, cors);
    const question = await readQuestion(request);
    if (!question) return json(400, { error: "طلب غير صالح." }, cors);
    const token = request.headers.get("X-Firebase-AppCheck");
    const claims = await verifyAppCheck(token, env);
    if (!claims) return json(401, { error: "التحقق غير صالح." }, cors);
    const ip = request.headers.get("CF-Connecting-IP");
    if (!ip || !(await takeQuota(env, ip))) return json(429, { error: "تعذر معالجة الطلب الآن." }, cors);
    const controller = new AbortController();
    const abortFromClient = () => controller.abort(request.signal.reason);
    if (request.signal.aborted) abortFromClient();
    else request.signal.addEventListener("abort", abortFromClient, { once: true });
    const timer = setTimeout(() => controller.abort(new Error("upstream timeout")), UPSTREAM_TIMEOUT_MS);
    let result;
    try { result = await gemini(env, question, fetch, controller.signal); }
    finally {
      clearTimeout(timer);
      request.signal.removeEventListener("abort", abortFromClient);
    }
    if (!result) return json(502, { error: "تعذر إكمال الطلب." }, cors);
    return json(200, result, cors);
  },
};
