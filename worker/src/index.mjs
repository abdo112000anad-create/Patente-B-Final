const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
const FIREBASE_JWKS_ENDPOINT = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const DEFAULT_CLOUDFLARE_MODEL = '@cf/zai-org/glm-4.7-flash';
const MAX_REQUEST_BYTES = 128 * 1024;
const MAX_PROVIDER_RESPONSE_BYTES = 64 * 1024;
const MAX_PROMPT_CHARS = 48_000;
const MAX_OUTPUT_TOKENS = 1_000;
const DEFAULT_PROVIDER_TIMEOUT_MS = 3_000;
const PROVIDERS = Object.freeze({groq: 'Groq API', cloudflare: 'Cloudflare Workers AI'});

let cachedJwks = null;
let cachedJwksUntil = 0;

function jsonResponse(body, status, origin = '') {
  const headers = {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
    'vary': 'Origin'
  };
  if (origin) {
    headers['access-control-allow-origin'] = origin;
    headers['access-control-allow-methods'] = 'POST, OPTIONS';
    headers['access-control-allow-headers'] = 'Authorization, Content-Type';
    headers['access-control-max-age'] = '3600';
  }
  return new Response(JSON.stringify(body), {status, headers});
}

function allowedOrigins(env = {}) {
  const configured = String(env.ALLOWED_ORIGINS || 'capacitor://localhost,https://localhost,http://localhost');
  return new Set(configured.split(',').map(value => value.trim()).filter(Boolean));
}

async function readBoundedText(response, maxBytes) {
  const declaredLength = Number(response.headers?.get?.('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) throw new Error('payload-too-large');
  const reader = response.body?.getReader?.();
  if (!reader) {
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > maxBytes) throw new Error('payload-too-large');
    return text;
  }
  const decoder = new TextDecoder();
  const parts = [];
  let bytes = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        try { await reader.cancel(); } catch {}
        throw new Error('payload-too-large');
      }
      parts.push(decoder.decode(value, {stream: true}));
    }
    parts.push(decoder.decode());
    return parts.join('');
  } finally {
    reader.releaseLock?.();
  }
}

function base64UrlBytes(value) {
  const normalized = String(value).replace(/-/gu, '+').replace(/_/gu, '/');
  const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

function decodeJsonPart(value) {
  return JSON.parse(new TextDecoder().decode(base64UrlBytes(value)));
}

async function loadJwks(fetchImpl, now) {
  if (cachedJwks && cachedJwksUntil > now) return cachedJwks;
  const response = await fetchImpl(FIREBASE_JWKS_ENDPOINT, {method: 'GET', redirect: 'error'});
  if (!response?.ok) throw new Error('firebase-key-fetch-failed');
  const data = await response.json();
  if (!Array.isArray(data?.keys)) throw new Error('firebase-key-set-invalid');
  cachedJwks = data.keys;
  cachedJwksUntil = now + 60 * 60 * 1000;
  return cachedJwks;
}

export async function verifyFirebaseIdToken(token, {projectId, fetchImpl = globalThis.fetch, now = Date.now()} = {}) {
  if (!projectId || typeof token !== 'string' || token.length > 12_000) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const header = decodeJsonPart(parts[0]);
    const claims = decodeJsonPart(parts[1]);
    if (header?.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) return null;
    const seconds = Math.floor(now / 1_000);
    if (claims?.iss !== `https://securetoken.google.com/${projectId}` || claims?.aud !== projectId ||
        typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 128 ||
        !Number.isFinite(claims.exp) || claims.exp <= seconds ||
        !Number.isFinite(claims.iat) || claims.iat > seconds + 60 ||
        (Number.isFinite(claims.nbf) && claims.nbf > seconds + 60)) return null;
    const key = (await loadJwks(fetchImpl, now)).find(candidate => candidate?.kid === header.kid && candidate?.kty === 'RSA');
    if (!key) return null;
    const cryptoImpl = globalThis.crypto;
    const publicKey = await cryptoImpl.subtle.importKey(
      'jwk', key, {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'}, false, ['verify']
    );
    const signedBytes = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const valid = await cryptoImpl.subtle.verify(
      'RSASSA-PKCS1-v1_5', publicKey, base64UrlBytes(parts[2]), signedBytes
    );
    return valid ? {uid: claims.sub, claims} : null;
  } catch {
    return null;
  }
}

function getMessages(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some(key => key !== 'messages') ||
      !Array.isArray(body.messages) || body.messages.length !== 2) return null;
  const [system, user] = body.messages;
  if (!system || system.role !== 'system' || typeof system.content !== 'string' ||
      !user || user.role !== 'user' || typeof user.content !== 'string') return null;
  if (!system.content.trim() || !user.content.trim() ||
      [...system.content].length > MAX_PROMPT_CHARS || [...user.content].length > MAX_PROMPT_CHARS) return null;
  return [
    {role: 'system', content: system.content.trim()},
    {role: 'user', content: user.content.trim()}
  ];
}

function boundedAnswer(value) {
  if (typeof value !== 'string') return '';
  const answer = value.trim();
  return [...answer].length > 0 && [...answer].length <= 12_000 ? answer : '';
}

async function callGroq(messages, env, fetchImpl, signal) {
  if (typeof env.GROQ_API_KEY !== 'string' || !env.GROQ_API_KEY.trim()) return '';
  const response = await fetchImpl(GROQ_ENDPOINT, {
    method: 'POST',
    redirect: 'error',
    signal,
    headers: {
      'authorization': `Bearer ${env.GROQ_API_KEY}`,
      'content-type': 'application/json',
      'accept': 'application/json'
    },
    body: JSON.stringify({
      model: String(env.GROQ_MODEL || 'llama-3.3-70b-versatile'),
      messages,
      stream: false,
      max_tokens: MAX_OUTPUT_TOKENS,
      temperature: 0.2
    })
  });
  if (!response?.ok || !/^application\/json(?:\s*;|$)/iu.test(response.headers?.get?.('content-type') || '')) return '';
  const data = JSON.parse(await readBoundedText(response, MAX_PROVIDER_RESPONSE_BYTES));
  return boundedAnswer(data?.choices?.[0]?.message?.content);
}

async function callCloudflareAI(messages, env) {
  if (!env.AI || typeof env.AI.run !== 'function') return '';
  const model = String(env.CLOUDFLARE_AI_MODEL || DEFAULT_CLOUDFLARE_MODEL);
  const result = await env.AI.run(model, {messages, stream: false, max_tokens: MAX_OUTPUT_TOKENS, temperature: 0.2});
  return boundedAnswer(result?.response ?? result?.choices?.[0]?.message?.content);
}

async function attemptProvider(operation, timeoutMs, parentSignal) {
  const controller = new AbortController();
  const forwardAbort = () => controller.abort();
  parentSignal?.addEventListener?.('abort', forwardAbort, {once: true});
  if (parentSignal?.aborted) controller.abort();
  let timer;
  try {
    const attempt = Promise.resolve().then(() => operation(controller.signal)).catch(() => '');
    const timeout = new Promise(resolve => {
      timer = setTimeout(() => { controller.abort(); resolve(''); }, timeoutMs);
    });
    return await Promise.race([attempt, timeout]);
  } finally {
    clearTimeout(timer);
    parentSignal?.removeEventListener?.('abort', forwardAbort);
    controller.abort();
  }
}

export function createLegalAssistantWorker({fetchImpl = globalThis.fetch, verifyToken = verifyFirebaseIdToken, providerTimeoutMs = DEFAULT_PROVIDER_TIMEOUT_MS} = {}) {
  const safeTimeout = Number.isFinite(providerTimeoutMs) && providerTimeoutMs > 0 ? Math.min(providerTimeoutMs, 5_000) : DEFAULT_PROVIDER_TIMEOUT_MS;
  return {
    async fetch(request, env = {}) {
      const url = new URL(request.url);
      if (url.pathname !== '/v1/legal-assistant') return jsonResponse({error: 'not_found'}, 404);
      const origin = request.headers.get('origin') || '';
      const originIsAllowed = Boolean(origin) && allowedOrigins(env).has(origin);
      if (request.method === 'OPTIONS') {
        return originIsAllowed
          ? new Response(null, {status: 204, headers: {
            'access-control-allow-origin': origin,
            'access-control-allow-methods': 'POST, OPTIONS',
            'access-control-allow-headers': 'Authorization, Content-Type',
            'access-control-max-age': '3600',
            'vary': 'Origin'
          }})
          : jsonResponse({error: 'origin_not_allowed'}, 403);
      }
      if (request.method !== 'POST') return jsonResponse({error: 'method_not_allowed'}, 405, originIsAllowed ? origin : '');
      if (!originIsAllowed) return jsonResponse({error: 'origin_not_allowed'}, 403);

      const contentType = request.headers.get('content-type') || '';
      const declaredLength = Number(request.headers.get('content-length'));
      if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES) {
        return jsonResponse({error: 'request_too_large'}, 413, origin);
      }
      if (!/^application\/json(?:\s*;|$)/iu.test(contentType)) {
        return jsonResponse({error: 'invalid_request'}, 400, origin);
      }
      const authorization = request.headers.get('authorization') || '';
      const tokenMatch = /^Bearer\s+([A-Za-z0-9._~-]+)$/u.exec(authorization);
      if (!tokenMatch) return jsonResponse({error: 'unauthorized'}, 401, origin);
      const identity = await verifyToken(tokenMatch[1], {projectId: String(env.FIREBASE_PROJECT_ID || ''), fetchImpl});
      if (!identity?.uid) return jsonResponse({error: 'unauthorized'}, 401, origin);

      let raw;
      try { raw = await readBoundedText(request, MAX_REQUEST_BYTES); }
      catch (error) { return jsonResponse({error: error?.message === 'payload-too-large' ? 'request_too_large' : 'invalid_request'}, error?.message === 'payload-too-large' ? 413 : 400, origin); }
      let body;
      try { body = JSON.parse(raw); } catch { return jsonResponse({error: 'invalid_request'}, 400, origin); }
      const messages = getMessages(body);
      if (!messages) return jsonResponse({error: 'invalid_request'}, 400, origin);

      const groqAnswer = await attemptProvider(signal => callGroq(messages, env, fetchImpl, signal), safeTimeout, request.signal);
      if (groqAnswer) return jsonResponse({answer: groqAnswer, provider: PROVIDERS.groq}, 200, origin);
      if (request.signal.aborted) return jsonResponse({error: 'providers_unavailable'}, 503, origin);
      const cloudflareAnswer = await attemptProvider(() => callCloudflareAI(messages, env), safeTimeout, request.signal);
      if (cloudflareAnswer) return jsonResponse({answer: cloudflareAnswer, provider: PROVIDERS.cloudflare}, 200, origin);
      return jsonResponse({error: 'providers_unavailable'}, 503, origin);
    }
  };
}

export default createLegalAssistantWorker();
