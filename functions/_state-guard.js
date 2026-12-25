const DEFAULT_TTL_MS = 120000;

function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + canonical(value[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}

function toBase64Url(bytes) {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function digest(value) {
  const bytes = new TextEncoder().encode(value);
  return toBase64Url(await crypto.subtle.digest("SHA-256", bytes));
}

export async function createStateToken({ state, scope, userId, now = Date.now() } = {}) {
  const normalizedScope = String(scope || "").trim();
  const normalizedUser = String(userId || "").trim();
  if (!normalizedScope || !normalizedUser) throw new Error("Escopo e usuário são obrigatórios para observar o estado.");
  const hash = await digest(normalizedScope + "\n" + normalizedUser + "\n" + canonical(state));
  return { version: 1, scope: normalizedScope, issuedAt: Number(now), hash };
}

export async function validateStateToken({ token, state, scope, userId, now = Date.now(), ttlMs = DEFAULT_TTL_MS } = {}) {
  if (!token || token.version !== 1 || token.scope !== String(scope || "") ||
      !Number.isFinite(Number(token.issuedAt)) || now - Number(token.issuedAt) < 0 ||
      now - Number(token.issuedAt) > Math.max(1000, Number(ttlMs) || DEFAULT_TTL_MS)) return false;
  const expected = await createStateToken({ state, scope, userId, now: Number(token.issuedAt) });
  return typeof token.hash === "string" && token.hash === expected.hash;
}

export function staleStateError(message = "O estado observado mudou. Leia novamente antes de tentar a mutação.") {
  const error = new Error(message);
  error.code = "stale_state";
  error.status = 409;
  return error;
}
