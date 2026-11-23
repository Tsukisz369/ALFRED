export function normalizarBaseOmniRoute(value) {
  const raw = String(value || "").trim();
  if (!raw) throw new Error("OMNIROUTE_BASE_URL não está configurada.");
  let parsed;
  try { parsed = new URL(raw); } catch { throw new Error("OMNIROUTE_BASE_URL precisa ser uma URL HTTPS válida."); }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error("OmniRoute deve usar HTTPS e não pode conter credenciais, query string ou fragmento na URL.");
  }
  if (!host.includes(".") || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")
    || host.endsWith(".internal") || host.endsWith(".test") || host.startsWith("[")
    || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes(":")) {
    throw new Error("Use um domínio público HTTPS para o gateway OmniRoute; endereços locais não são alcançáveis pelo Cloudflare.");
  }
  const path = parsed.pathname.replace(/\/+$/, "");
  const apiPath = /\/v1$/i.test(path) ? path : (path || "") + "/v1";
  return parsed.origin + apiPath;
}

export function normalizarChaveOmniRoute(value) {
  return String(value || "").trim().replace(/^Bearer\s+/i, "");
}
