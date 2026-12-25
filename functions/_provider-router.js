import { resolveProviderCredential } from "./_byok.js";

const ALIASES = Object.freeze({
  planning: ["ALFRED_PLANNING_PROVIDER", "ALFRED_PLANNING_MODEL"],
  general: ["ALFRED_GENERAL_PROVIDER", "ALFRED_GENERAL_MODEL"],
  fast: ["ALFRED_FAST_PROVIDER", "ALFRED_FAST_MODEL"],
});
const ENV_KEYS = Object.freeze({
  gemini: "GEMINI_API_KEY", antigravity: "GEMINI_API_KEY",
  groq: "GROQ_API_KEY", openrouter: "OPENROUTER_API_KEY",
  minimax: "MINIMAX_API_KEY", cohere: "COHERE_API_KEY",
  venice: "VENICE_API_KEY", openai_compatible: "ALFRED_OPENAI_COMPATIBLE_API_KEY",
  omniroute: "OMNIROUTE_API_KEY",
});
const AUTO_PROVIDER_ORDER = Object.freeze([
  { provider: "gemini", envKey: "GEMINI_API_KEY", model: env => String(env.ALFRED_AUTO_GEMINI_MODEL || env.ALFRED_GREETING_GEMINI_MODEL || "gemini-3.5-flash-lite") },
  { provider: "groq", envKey: "GROQ_API_KEY", model: env => String(env.ALFRED_AUTO_GROQ_MODEL || "openai/gpt-oss-20b") },
  { provider: "cohere", envKey: "COHERE_API_KEY", model: env => String(env.ALFRED_AUTO_COHERE_MODEL || "command-r7b-12-2024") },
  { provider: "cloudflare", envKey: null, model: env => String(env.ALFRED_AUTO_CLOUDFLARE_MODEL || "@cf/ibm-granite/granite-4.0-h-micro") },
]);

export function resolveAutoProvider({ env = {} } = {}) {
  for (const candidate of AUTO_PROVIDER_ORDER) {
    const configured = candidate.provider === "cloudflare"
      ? Boolean(env.AI && typeof env.AI.run === "function")
      : Boolean(String(env[candidate.envKey] || "").trim());
    if (configured) return Object.freeze({
      provider: candidate.provider,
      model: candidate.model(env),
      fallbackOrder: AUTO_PROVIDER_ORDER.map(item => item.provider),
    });
  }
  return Object.freeze({ provider: "", model: "", fallbackOrder: AUTO_PROVIDER_ORDER.map(item => item.provider) });
}

const GOOGLE_PROVIDERS = new Set(["gemini", "antigravity"]);
const BYOK_PROVIDERS = new Set(["gemini", "groq", "openrouter", "cohere", "minimax", "venice", "openai_compatible", "omniroute"]);

export function resolveProviderAlias({ alias, selectedProvider, selectedModel, env = {} } = {}) {
  const logical = Object.prototype.hasOwnProperty.call(ALIASES, alias) ? alias : "general";
  if (String(selectedProvider || "").trim().toLowerCase() === "auto") {
    const automatic = resolveAutoProvider({ env });
    return Object.freeze({
      alias: logical,
      provider: automatic.provider,
      model: automatic.model,
      configuredOverride: false,
      auto: true,
      fallbackOrder: automatic.fallbackOrder,
    });
  }
  const [providerEnv, modelEnv] = ALIASES[logical];
  return Object.freeze({
    alias: logical,
    provider: String(env[providerEnv] || selectedProvider || "").trim(),
    model: String(env[modelEnv] || selectedModel || "").trim(),
    configuredOverride: Boolean(env[providerEnv] || env[modelEnv]),
    auto: false,
  });
}

export function createProviderTransport({ request, env = {} } = {}) {
  function credential(provider) {
    const credentialProvider = provider === "antigravity" ? "gemini" : provider;
    const resolved = resolveProviderCredential({ request, provider: credentialProvider, env });
    if (!resolved.ok) throw new Error(resolved.error || "Credencial do provedor indisponível.");
    if (resolved.key) return String(resolved.key).trim().replace(/^Bearer\s+/i, "");
    const envName = ENV_KEYS[provider];
    return envName ? String(env[envName] || "").trim().replace(/^Bearer\s+/i, "") : "";
  }
  return Object.freeze({
    isConfigured(provider) {
      const supplied = String(request?.headers?.get("X-Alfred-Provider-Key") || "");
      if (supplied) {
        const normalizedProvider = provider === "antigravity" ? "gemini" : provider;
        if (!BYOK_PROVIDERS.has(normalizedProvider)) throw new Error("BYOK não é compatível com este provedor.");
        if (supplied.length > 4096 || supplied !== supplied.trim() || /[\\r\\n\\0]/.test(supplied)) throw new Error("Cabeçalho BYOK inválido.");
        return true;
      }
      if (provider === "cloudflare") return Boolean(env.AI && typeof env.AI.run === "function");
      const envName = ENV_KEYS[provider === "antigravity" ? "gemini" : provider];
      return Boolean(envName && env[envName]);
    },
    async fetch(alias, provider, input, init = {}) {
      if (!["planning", "general", "fast"].includes(alias)) throw new Error("Alias de execução inválido.");
      const url = new URL(input);
      if (url.protocol !== "https:" || url.username || url.password) throw new Error("O transporte de provedores exige endpoint HTTPS sem credenciais embutidas.");
      const key = credential(provider);
      if (!key) throw new Error("A credencial do alias " + alias + " não está configurada para o provedor " + provider + ".");
      const headers = new Headers(init.headers || {});
      headers.delete("Authorization");
      headers.delete("x-goog-api-key");
      if (GOOGLE_PROVIDERS.has(provider)) headers.set("x-goog-api-key", key);
      else headers.set("Authorization", "Bearer " + key);
      return fetch(url.toString(), { ...init, headers });
    },
  });
}
