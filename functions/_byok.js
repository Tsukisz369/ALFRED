const HEADER_NAME = "X-Alfred-Provider-Key";
const HEADER_PROVIDERS = new Set(["gemini", "groq", "openrouter", "cohere", "minimax", "venice", "openai_compatible", "omniroute"]);

export function resolveProviderCredential({ request, provider, env = {} } = {}) {
  const allowed = HEADER_PROVIDERS.has(String(provider || ""));
  let supplied = "";
  try { supplied = String(request?.headers?.get(HEADER_NAME) || ""); } catch {}
  if (supplied) {
    if (!allowed) return { ok: false, error: "BYOK não é compatível com este provedor." };
    if (supplied.length > 4096 || supplied !== supplied.trim() || /[\r\n\0]/.test(supplied)) {
      return { ok: false, error: "Cabeçalho BYOK inválido." };
    }
    return { ok: true, key: supplied, source: "client", byok: true };
  }
  const envKeys = {
    gemini: env.GEMINI_API_KEY,
    groq: env.GROQ_API_KEY,
    openrouter: env.OPENROUTER_API_KEY,
    cohere: env.COHERE_API_KEY,
    minimax: env.MINIMAX_API_KEY,
    venice: env.VENICE_API_KEY,
    openai_compatible: env.ALFRED_OPENAI_COMPATIBLE_API_KEY,
    omniroute: env.OMNIROUTE_API_KEY,
  };
  return { ok: true, key: envKeys[provider] || null, source: envKeys[provider] ? "environment" : "missing", byok: false };
}

export const BYOK_HEADER_NAME = HEADER_NAME;
