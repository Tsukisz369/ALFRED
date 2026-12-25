const RESTRICTED_NLU_MARKERS = /O perfil Restrito|alfred-nlu-tfidf-v1/i;
const FALLBACK_MODEL_MARKERS = /^(?:deterministic-research-synthesis|local-conversation|alfred-(?:offline|knowledge-memory|orientacao|core)(?:$|[-/]))/i;
const FALLBACK_PROVIDER_MARKERS = /^(?:rules|local|fallback|memoria|alfred-core)$/i;
const SUPPORTED_LLM_PROVIDERS = new Set(["gemini", "antigravity", "groq", "openrouter", "minimax", "cohere", "venice", "openai_compatible", "omniroute", "cloudflare"]);
const ERROR_RESPONSE_MARKERS = /^(?:peço perdão.*não consegui concluir|não foi possível concluir|não foi possível (?:realizar|responder|processar)|falha interna no processamento|os provedores de ia estão indisponíveis|serviço temporariamente indisponível|não consegui (?:concluir|processar)|ocorreu um erro ao processar)/i;

export function isSafeAnswerCacheEntry({ answer = "", model = "", provider = "", fallback = false, status = 200 } = {}, { allowStrictNlu = false } = {}) {
  const text = String(answer || "").trim();
  const modelId = String(model || "").trim();
  const providerId = String(provider || "").trim().toLowerCase();
  const httpStatus = Number(status);
  if (!text || !modelId || !SUPPORTED_LLM_PROVIDERS.has(providerId) || fallback === true) return false;
  if (Number.isFinite(httpStatus) && (httpStatus < 200 || httpStatus >= 300)) return false;
  if (FALLBACK_MODEL_MARKERS.test(modelId) || FALLBACK_PROVIDER_MARKERS.test(providerId)) return false;
  if (/deterministic-research-synthesis|local-conversation/i.test(text)) return false;
  if (RESTRICTED_NLU_MARKERS.test(modelId) || RESTRICTED_NLU_MARKERS.test(text)) return allowStrictNlu === true;
  if (ERROR_RESPONSE_MARKERS.test(text)) return false;
  return true;
}

export function isSafeAnswerCacheWrite(input = {}) {
  const model = String(input.model || "");
  const provider = String(input.provider || "").toLowerCase();
  if (provider === "rules" || /alfred-nlu-tfidf-v1/i.test(model) || input.fallback === true) return false;
  return isSafeAnswerCacheEntry(input, { allowStrictNlu: false });
}
