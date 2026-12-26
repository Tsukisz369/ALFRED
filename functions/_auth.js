const COOKIE = "alfred_session";
const SESSION_DAYS = 30;

export function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra },
  });
}

export function sameOrigin(request) {
  const origin = request.headers.get("Origin");
  return !origin || origin === new URL(request.url).origin;
}

function bytesToHex(bytes) { return [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, "0")).join(""); }
function hexToBytes(hex) { return new Uint8Array((hex.match(/.{1,2}/g) || []).map(x => parseInt(x, 16))); }
async function sha256(value) { return bytesToHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))); }

export async function hashPassword(password, saltHex) {
  const salt = saltHex ? hexToBytes(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 100000, hash: "SHA-256" }, key, 256);
  return { salt: bytesToHex(salt), hash: bytesToHex(bits) };
}

export async function createSession(userId, db) {
  if (!userId || !db) throw new Error("Não foi possível criar a sessão.");
  const raw = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
  const tokenHash = await sha256(raw);
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  await db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").bind(tokenHash, userId, expires).run();
  return sessionCookie(raw);
}

export async function getUser(request, env) {
  if (!env.DB) return null;
  const cookie = request.headers.get("Cookie") || "";
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})(?:;|$)`));
  if (!match) return null;
  const tokenHash = await sha256(match[1]);
  const now = new Date().toISOString();
  const row = await env.DB.prepare(`SELECT users.id, users.email, users.name FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.token_hash = ? AND sessions.expires_at > ?`).bind(tokenHash, now).first();
  if (row) return row;
  // Remove apenas a sessão vencida associada ao token apresentado.
  try { await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ? AND expires_at <= ?").bind(tokenHash, now).run(); } catch {}
  return null;
}

export async function requireUser(context) {
  return getUser(context.request, context.env);
}

// Guard administrativo explícito. Nenhum privilégio é inferido do nome,
// e-mail, perfil ou de qualquer campo controlado pelo navegador.
export async function requireAdmin(context) {
  const user = await getUser(context.request, context.env);
  if (!user) return null;
  if (String(context.env.ALFRED_OWNER_USER_ID || "") === String(user.id)) return user;
  if (!context.env.DB) return null;
  const row = await context.env.DB.prepare("SELECT role FROM users WHERE id = ?").bind(user.id).first().catch(() => null);
  return row?.role === "admin" || row?.role === "owner" ? user : null;
}

export async function requireOwner(context) {
  const user = await getUser(context.request, context.env);
  if (!user) return null;
  if (String(context.env.ALFRED_OWNER_USER_ID || "") === String(user.id)) return user;
  const row = await context.env.DB?.prepare("SELECT role FROM users WHERE id = ?").bind(user.id).first().catch(() => null);
  return row?.role === "owner" || row?.role === "admin" ? user : null;
}

export async function revokeSession(request, env) {
  const cookie = request.headers.get("Cookie") || "";
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})(?:;|$)`));
  if (match && env.DB) await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(match[1])).run();
}

export function sessionCookie(value = "", clear = false) {
  return `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${clear ? 0 : SESSION_DAYS * 86400}`;
}

// Limitação de requisições local ao isolate do Worker.
 // Não usa D1: o controle de tráfego não pode consumir a mesma franquia de
 // gravações que o chat precisa para funcionar. É uma proteção best-effort,
 // não um contador global entre isolates/regiões.
const RATE_LIMIT_MAX_BUCKETS = 5000;
const RATE_LIMIT_PROFILES = Object.freeze({
  fast: { limit: 90, windowSeconds: 60 },
  standard: { limit: 45, windowSeconds: 60 },
  deep: { limit: 20, windowSeconds: 60 },
  research: { limit: 12, windowSeconds: 60 },
});

export function resolveRateLimitProfile(route) {
  return RATE_LIMIT_PROFILES[String(route || "")] || null;
}

const rateLimitBuckets = new Map();
let rateLimitCalls = 0;

export async function rateLimit(request, env, scope, limit, windowSeconds, nowMs = Date.now()) {
  void env;
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const fingerprint = await sha256(`${scope}:${ip}`);
  const key = `${scope}:${fingerprint}`;
  const windowMs = Math.max(1, Number(windowSeconds) || 60) * 1000;
  const now = Number(nowMs) || Date.now();

  let bucket = rateLimitBuckets.get(key);
  if (!bucket || now - bucket.windowStart >= windowMs || now < bucket.windowStart) {
    bucket = { windowStart: now, hits: 0, windowMs };
  }
  bucket.hits += 1;
  rateLimitBuckets.delete(key);
  rateLimitBuckets.set(key, bucket);

  rateLimitCalls += 1;
  if (rateLimitCalls % 128 === 0 || rateLimitBuckets.size > RATE_LIMIT_MAX_BUCKETS) {
    for (const [bucketKey, value] of rateLimitBuckets) {
      if (now - value.windowStart >= value.windowMs || now < value.windowStart) rateLimitBuckets.delete(bucketKey);
      if (rateLimitBuckets.size <= RATE_LIMIT_MAX_BUCKETS) break;
    }
    while (rateLimitBuckets.size > RATE_LIMIT_MAX_BUCKETS) {
      const oldest = rateLimitBuckets.keys().next().value;
      if (oldest === undefined) break;
      rateLimitBuckets.delete(oldest);
    }
  }

  const remaining = Math.max(0, limit - bucket.hits);
  const retryAfter = Math.max(1, Math.ceil((bucket.windowStart + windowMs - now) / 1000));
  return {
    ok: bucket.hits <= limit,
    remaining,
    retryAfter,
    headers: {
      "Retry-After": String(retryAfter),
      "X-RateLimit-Limit": String(Math.max(0, Number(limit) || 0)),
      "X-RateLimit-Remaining": String(remaining),
      "X-RateLimit-Reset": String(Math.ceil((bucket.windowStart + windowMs) / 1000)),
    },
    backend: "worker-memory",
    approximate: true,
  };
}

export async function checkSharedRateLimit(kv, key, limit, windowSeconds, nowSeconds = Math.floor(Date.now() / 1000)) {
  if (!kv || !key) return { ok: true, skipped: true };
  const ttl = Math.max(1, Number(windowSeconds) || 60);
  const max = Math.max(1, Number(limit) || 1);
  try {
    const raw = await kv.get(key);
    let bucket = raw ? JSON.parse(raw) : null;
    if (!bucket || bucket.windowStart + ttl <= nowSeconds || bucket.windowStart > nowSeconds) {
      bucket = { windowStart: nowSeconds, hits: 0 };
    }
    bucket.hits += 1;
    await kv.put(key, JSON.stringify(bucket), { expirationTtl: ttl });
    const remaining = Math.max(0, max - bucket.hits);
    const retryAfter = Math.max(1, bucket.windowStart + ttl - nowSeconds);
    return {
      ok: bucket.hits <= max, remaining, retryAfter,
      headers: {
        "Retry-After": String(retryAfter),
        "X-RateLimit-Limit": String(max),
        "X-RateLimit-Remaining": String(remaining),
        "X-RateLimit-Reset": String(bucket.windowStart + ttl),
      },
      backend: "kv-fixed-window",
      approximate: true,
    };
  } catch {
    return { ok: true, skipped: true, backend: "worker-memory", approximate: true };
  }
}

export async function verifyTurnstile(request, env, token) {
  if (!env.TURNSTILE_SECRET_KEY || !env.TURNSTILE_SITE_KEY) return { ok: false, unavailable: true };
  if (!token || typeof token !== "string" || token.length > 2048) return { ok: false };
  const form = new FormData();
  form.append("secret", env.TURNSTILE_SECRET_KEY);
  form.append("response", token);
  const ip = request.headers.get("CF-Connecting-IP");
  if (ip) form.append("remoteip", ip);
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
    const result = await response.json();
    return { ok: response.ok && result.success === true };
  } catch { return { ok: false }; }
}
