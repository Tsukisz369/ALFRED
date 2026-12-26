import { json, getUser, rateLimit } from "../../_auth.js";
import { normalizarBaseOmniRoute, normalizarChaveOmniRoute } from "../../_chat-omniroute.js";

const NON_CHAT_MODEL = /(?:embedding|image|audio|transcri(?:ption|ber)|text-to-speech|tts|rerank|moderation|video)/i;
const AUTO_MODELS = ["auto", "auto/coding", "auto/fast", "auto/cheap", "auto/offline", "auto/smart"];

export function normalizarModelosOmniRoute(payload) {
  const rows = Array.isArray(payload?.data) ? payload.data : [];
  const seen = new Set();
  const models = [];
  for (const id of AUTO_MODELS) {
    seen.add(id);
    models.push({ id, owned_by: "omniroute", kind: "auto" });
  }
  for (const model of rows) {
    const id = typeof model?.id === "string" ? model.id.trim().slice(0, 180) : "";
    if (!id || NON_CHAT_MODEL.test(id) || seen.has(id)) continue;
    if (!/^[A-Za-z0-9._:@/+ -]+$/.test(id) || id.includes("..")) continue;
    seen.add(id);
    models.push({
      id,
      owned_by: typeof model.owned_by === "string" ? model.owned_by.slice(0, 100) : null,
      kind: /^(?:combo\/|auto(?:\/|$))/.test(id) ? "combo" : "model",
      context_length: Number.isFinite(Number(model.context_length)) ? Number(model.context_length) : null,
    });
  }
  return models;
}

export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, `omniroute-models:${user.id}`, 20, 60);
  if (!rate.ok) return json({ error: "Limite temporário de consultas ao catálogo OmniRoute atingido." }, 429, rate.headers);

  const key = normalizarChaveOmniRoute(env.OMNIROUTE_API_KEY);
  if (!key) return json({ error: "OMNIROUTE_API_KEY não está configurada." }, 503);
  let base;
  try { base = normalizarBaseOmniRoute(env.OMNIROUTE_BASE_URL); }
  catch (error) { return json({ error: error.message }, 503); }

  try {
    const response = await fetch(base + "/models", {
      headers: { Authorization: "Bearer " + key, Accept: "application/json" },
      signal: AbortSignal.timeout(12000),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const detail = payload?.error?.message || payload?.error || payload?.message || `HTTP ${response.status}`;
      return json({ error: `OmniRoute Models API: ${String(detail).slice(0, 350)}` }, response.status === 429 ? 429 : 502, response.status === 429 && response.headers.get("Retry-After") ? { "Retry-After": response.headers.get("Retry-After") } : {});
    }
    return json({ models: normalizarModelosOmniRoute(payload), fetchedAt: new Date().toISOString() });
  } catch (error) {
    return json({
      error: error?.name === "TimeoutError" ? "A consulta ao catálogo OmniRoute excedeu 12 segundos." : String(error?.message || "Falha ao consultar catálogo OmniRoute.").slice(0, 350),
    }, 502);
  }
}
