const PROVIDER_LABELS = Object.freeze({
  cloudflare: "Cloudflare Workers AI",
  gemini: "Google Gemini",
  antigravity: "Google Antigravity",
  groq: "Groq",
  openrouter: "OpenRouter",
  minimax: "MiniMax",
  cohere: "Cohere",
  omniroute: "OmniRoute",
  hf: "Hugging Face",
});

function normalize(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

/**
 * Only intercepts a focused request to identify the provider and model used
 * for the current answer. The returned identity is derived from server-side
 * dispatch results, never from model-generated prose.
 */
export function buildExecutionIdentityResponse(userMessage, provider, model) {
  const message = String(userMessage || "").trim();
  const normalized = normalize(message);
  const mentionsBoth = /\bprovedor\b/.test(normalized) && /\bmodelo\b/.test(normalized);
  const asksWhichWereUsed = /\b(?:utilizados|utilizadas|usados|usadas|efetivos|efetivas)\b/.test(normalized);
  const focusedRequest = /\b(?:informe|diga|mostre|identifique|qual|quais)\b/.test(normalized);
  const asksForMore = /\b(?:explique|justifique|compare|detalhe|por que|porque|como funciona|alem disso)\b/.test(normalized);

  if (!mentionsBoth || !asksWhichWereUsed || !focusedRequest || asksForMore) return null;

  const providerKey = String(provider || "").trim().toLowerCase();
  const providerName = PROVIDER_LABELS[providerKey] || String(provider || "não identificado");
  const effectiveModel = String(model || "").trim() || "não informado";
  const prefixMatch = message.match(/(?:responda|retorne)\s+somente\s*:\s*([\s\S]*?)(?=\s+(?:informe|diga|mostre|identifique)\b)/i);
  const prefix = prefixMatch?.[1]?.trim().replace(/[.!?]+$/, "");

  const identity = "Provedor: " + providerName + ". Modelo: " + effectiveModel + ".";
  return {
    text: prefix ? prefix + ". " + identity : identity,
    provider: providerKey,
    providerName,
    model: effectiveModel,
    authoritative: true,
  };
}
