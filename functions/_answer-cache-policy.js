const RESTRICTED_NLU_MARKERS = /O perfil Restrito|alfred-nlu-tfidf-v1/i;
const FALLBACK_MODEL_MARKERS = /^alfred-(?:offline|knowledge-memory|orientacao|core)(?:$|[-/])/i;
const ERROR_RESPONSE_MARKERS = /^(?:peço perdão.*não consegui concluir|não foi possível concluir|falha interna no processamento|os provedores de ia estão indisponíveis)/i;

export function isSafeAnswerCacheEntry({ answer = "", model = "", provider = "", fallback = false } = {}, { allowStrictNlu = false } = {}) {
  const text = String(answer || "").trim();
  const modelId = String(model || "").trim();
  const providerId = String(provider || "").trim().toLowerCase();
  if (!text || fallback === true || FALLBACK_MODEL_MARKERS.test(modelId)) return false;
  if (RESTRICTED_NLU_MARKERS.test(modelId) || RESTRICTED_NLU_MARKERS.test(text)) return allowStrictNlu === true;
  if (providerId === "rules") return false;
  if (ERROR_RESPONSE_MARKERS.test(text)) return false;
  return true;
}

export function isSafeAnswerCacheWrite(input = {}) {
  const model = String(input.model || "");
  const provider = String(input.provider || "").toLowerCase();
  if (provider === "rules" || /alfred-nlu-tfidf-v1/i.test(model) || input.fallback === true) return false;
  return isSafeAnswerCacheEntry(input, { allowStrictNlu: false });
}
