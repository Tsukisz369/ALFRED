const RESTRICTED_NLU_MARKERS = /O perfil Restrito|alfred-nlu-tfidf-v1/i;
const FALLBACK_MODEL_MARKERS = /^(?:deterministic-research-synthesis|local-conversation|alfred-(?:offline|knowledge-memory|orientacao|core)(?:$|[-/]))/i;
const FALLBACK_PROVIDER_MARKERS = /^(?:rules|local|fallback|memoria|alfred-core)$/i;
const SUPPORTED_LLM_PROVIDERS = new Set(["gemini", "antigravity", "groq", "openrouter", "minimax", "cohere", "venice", "openai_compatible", "omniroute", "cloudflare"]);
const ERROR_RESPONSE_MARKERS = /^(?:peço perdão.*não consegui concluir|não foi possível concluir|não foi possível (?:realizar|responder|processar)|falha interna no processamento|os provedores de ia estão indisponíveis|serviço temporariamente indisponível|não consegui (?:concluir|processar)|ocorreu um erro ao processar)/i;

// Cache is deliberately excluded whenever correctness depends on the current person or clock.
function normalizeCacheText(value) {
  return String(value || "").toLocaleLowerCase("pt-BR").normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ").trim();
}
const PERSONAL_OR_TEMPORAL_QUESTION = /\b(?:quem sou eu|voce sabe quem eu sou|sabe quem eu sou|quem e voce|me fale sobre voce|fale sobre voce|who am i|who are you|what are you|qual (?:e )?(?:o )?meu nome|como (?:eu )?me chamo|what is my name|what s my name|me conhece|voce me conhece|o que voce sabe sobre mim|o que voce lembra de mim|what do you know about me|what do you remember about me|sobre mim|meu perfil|minhas informacoes|meus dados|informacoes pessoais|sou seu criador|eu sou seu criador|bom dia|boa tarde|boa noite|boa madrugada|como esta hoje|como (?:voce )?(?:esta|vai) (?:hoje|agora)|como voce esta|como vai voce|how are you today|que horas|que dia (?:e hoje|hoje)|qual (?:e )?a data|data de hoje|horario local|hora local|onde estou|minha localizacao|where am i|what time is it|what day is it)\b/i;
const GENERIC_IDENTITY_REFUSAL = /(?:nao tenho acesso a (?:suas? )?informacoes pessoais|nao tenho informacoes pessoais sobre voce|nao sei (?:quem voce e|seu nome)|voce e o usuario que esta interagindo comigo|you are the user interacting with me|i do not have access to personal information|i don t have access to personal information|i don t know your name)/i;

export function isAnswerCacheQuestionRestricted(question = "") {
  return PERSONAL_OR_TEMPORAL_QUESTION.test(normalizeCacheText(question));
}

export function isSafeAnswerCacheEntry({ question = "", answer = "", model = "", provider = "", fallback = false, status = 200 } = {}, { allowStrictNlu = false } = {}) {
  const text = String(answer || "").trim();
  const modelId = String(model || "").trim();
  const providerId = String(provider || "").trim().toLowerCase();
  const httpStatus = Number(status);
  if (!text || !modelId || !SUPPORTED_LLM_PROVIDERS.has(providerId) || fallback === true) return false;
  if (isAnswerCacheQuestionRestricted(question) || GENERIC_IDENTITY_REFUSAL.test(normalizeCacheText(text))) return false;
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
