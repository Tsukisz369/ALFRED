import { getProvider } from "./catalog.js";
import { httpRequest } from "../net/http-client.js";

function normalizeModels(providerId, payload) {
  const rows = providerId === "gemini" ? (payload.models || [])
    : providerId === "ollama" ? (payload.models || [])
    : providerId === "lmstudio" ? (payload.data || [])
    : providerId === "cohere" ? (payload.models || [])
    : (payload.data || payload.models || []);
  if (!Array.isArray(rows)) throw new Error("Resposta de modelos em formato inesperado.");
  return rows.map(row => {
    const id = row.id || row.name || row.model || row.model_id;
    if (!id) return null;
    const context = row.context_length ?? row.context_window ?? row.max_context_length ?? row.inputTokenLimit ?? row.input_token_limit ?? null;
    const methods = row.supportedGenerationMethods || row.supported_generation_methods || [];
    if (providerId === "gemini" && methods.length && !methods.includes("generateContent")) return null;
    return { id: String(id).replace(/^models\//, ""), name: row.displayName || row.name || String(id), contextWindow: context !== null && context !== undefined && Number.isFinite(Number(context)) ? Number(context) : null, provider: providerId };
  }).filter(Boolean);
}

/**
 * Lists models directly from the provider. The API key is used only in the
 * provider-specific request header and is never persisted or forwarded.
 */
export async function discoverModels(providerId, apiKey = "", options = {}) {
  const provider = getProvider(providerId);
  const fetchImpl = options.request || ((url, init) => httpRequest(url, init, options));
  if (provider.kind === "remote" && (!apiKey || typeof apiKey !== "string")) throw new Error("Informe uma chave de API válida.");
  const headers = { Accept: "application/json" };
  if (providerId === "gemini") headers["x-goog-api-key"] = apiKey;
  else if (providerId === "ollama") { /* local server normally has no auth */ }
  else if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const response = await fetchImpl(provider.modelsEndpoint, { method:"GET", headers, signal:options.signal });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new Error("Chave inválida ou sem permissão (HTTP " + response.status + ").");
    throw new Error("Falha ao consultar modelos do provedor (HTTP " + response.status + ").");
  }
  const payload = await response.json();
  const models = normalizeModels(providerId, payload);
  if (!models.length) throw new Error("A chave respondeu, mas nenhum modelo utilizável foi listado.");
  return models;
}
