export const MAX_URL_LENGTH = 2048;
export const MAX_STEPS = 5;

export function validatePublicUrl(value) {
  if (typeof value !== "string" || value.length > MAX_URL_LENGTH) return null;
  let url;
  try { url = new URL(value); } catch { return null; }
  if (!["https:","http:"].includes(url.protocol) || url.username || url.password) return null;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") ||
      host.endsWith(".internal") || host.endsWith(".test") || host.endsWith(".invalid") ||
      host.includes(":") || /^\d+(?:\.\d+){0,3}$/.test(host)) return null;
  if (host === "0.0.0.0" || host === "127.0.0.1" || host.startsWith("10.") || host.startsWith("192.168.") ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) || host === "169.254.169.254") return null;
  return url.toString();
}

function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value && typeof value === "object") return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + canonical(value[key])).join(",") + "}";
  return JSON.stringify(value);
}
async function digest(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical(value)));
  return [...new Uint8Array(bytes)].map(byte => byte.toString(16).padStart(2,"0")).join("");
}
export async function createObservedState(snapshot, now = Date.now()) {
  return { observedAt: now, hash: await digest({ url: snapshot.url, title: snapshot.title, interactive: snapshot.interactive }) };
}
export async function validateObservedState(token, snapshot, now = Date.now(), ttlMs = 30000) {
  if (!token || !Number.isFinite(token.observedAt) || now < token.observedAt || now-token.observedAt > ttlMs) return false;
  const current = await createObservedState(snapshot, token.observedAt);
  return current.hash === token.hash;
}
export function requiresConfirmation(text) {
  return /\b(pagamento|pagar|comprar|checkout|excluir|apagar|deletar|remover conta|login|logar|entrar na conta|senha|password|credential|credencial|transferir|enviar dinheiro|publicar|enviar mensagem|submit)\b/i.test(String(text || ""));
}
export function clampSteps(value) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(1, Math.min(MAX_STEPS, Math.floor(number))) : 4;
}
