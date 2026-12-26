import { json, getUser, rateLimit } from "../../_auth.js";
import { GROQ_MODEL_LIMITS } from "../chat.js";

const NON_CHAT_MODEL = /(?:whisper|orpheus|prompt-guard|embedding|transcri(?:ption|ber)|text-to-speech|tts|audio)/i;

export function normalizarModelosGroq(payload) {
  const rows = Array.isArray(payload?.data) ? payload.data : [];
  return rows
    .filter(model => typeof model?.id === "string" && model.id && !NON_CHAT_MODEL.test(model.id) && model.active !== false && GROQ_MODEL_LIMITS[model.id] && !GROQ_MODEL_LIMITS[model.id].specialized)
    .map(model => ({
      id: model.id,
      owned_by: typeof model.owned_by === "string" ? model.owned_by : null,
      context_window: Number.isFinite(Number(model.context_window)) ? Number(model.context_window) : null,
      max_completion_tokens: Number.isFinite(Number(model.max_completion_tokens)) ? Number(model.max_completion_tokens) : null,
      limits: GROQ_MODEL_LIMITS[model.id],
    }))
    .sort((a, b) => {
      const rank = id => id === "openai/gpt-oss-20b" ? 0 : id === "allam-2-7b" ? 1 : id === "openai/gpt-oss-120b" ? 2 : id === "qwen/qwen3.8-27b" ? 3 : 4;
      return rank(a.id) - rank(b.id) || a.id.localeCompare(b.id);
    });
}

export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, `groq-models:${user.id}`, 20, 60);
  if (!rate.ok) return json({ error: "Limite temporário de consultas ao catálogo atingido." }, 429, rate.headers);
  const key = String(env.GROQ_API_KEY || "").trim();
  if (!key) return json({ error: "GROQ_API_KEY não está configurada." }, 503);
  try {
    const response = await fetch("https://api.groq.com/openai/v1/models", {
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(12000),
    });
    let payload = {};
    try { payload = await response.json(); } catch {}
    if (!response.ok) {
      const detail = payload?.error?.message || payload?.error || payload?.message || `HTTP ${response.status}`;
      return json({ error: `Groq Models API: ${String(detail).slice(0, 400)}` }, response.status === 429 ? 429 : 502, response.status === 429 && response.headers.get("Retry-After") ? { "Retry-After": response.headers.get("Retry-After") } : {});
    }
    return json({ models: normalizarModelosGroq(payload), quotas: GROQ_MODEL_LIMITS, fetchedAt: new Date().toISOString() });
  } catch (error) {
    return json({ error: error?.name === "TimeoutError" ? "A Groq Models API excedeu 12 segundos." : String(error?.message || "Falha ao consultar catálogo Groq.").slice(0, 400) }, 502);
  }
}
