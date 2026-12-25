import { json, getUser, rateLimit, sameOrigin } from "../../_auth.js";
import { recommendModel } from "../../_learning.js";

const MODELS = [
  ["cloudflare:cloudflare-glm47", "cloudflare", "GLM-4.7 Flash"],
  ["cloudflare:cloudflare-gemma4", "cloudflare", "Gemma 4 26B"],
  ["cloudflare:cloudflare-gptoss20b", "cloudflare", "GPT-OSS 20B"],
  ["cloudflare:cloudflare-granite4", "cloudflare", "Granite 4.0 H-Micro"],
  ["cloudflare:cloudflare-phonellm", "cloudflare", "PhoneLLM Mini"],
  ["gemini:gemini-3.5-flash-lite", "gemini", "Gemini 3.5 Flash Lite"],
  ["gemini:gemini-3.1-flash-lite", "gemini", "Gemini 3.1 Flash Lite"],
  ["gemini:gemini-3.8-flash", "gemini", "Gemini 3.8 Flash"],
  ["antigravity:gemini-4-hydrogen", "antigravity", "Gemini 4 Hydrogen"],
  ["antigravity:gemini-4-carbon", "antigravity", "Gemini 4 Carbon"],
  ["antigravity:gemini-4-argon", "antigravity", "Gemini 4 Argon"],
  ["antigravity:gemini-4-neon", "antigravity", "Gemini 4 Neon"],
  ["groq:openai/gpt-oss-20b", "groq", "GPT-OSS 20B"],
  ["groq:openai/gpt-oss-120b", "groq", "GPT-OSS 120B"],
  ["groq:allam-2-7b", "groq", "Allam 2 7B"],
  ["groq:qwen/qwen3.8-27b", "groq", "Qwen 3.8 27B"],
  ["openrouter:amazon/ergo-1.0", "openrouter", "Amazon Ergo 1.0"],
  ["openrouter:openrouter/free", "openrouter", "OpenRouter Free"],
  ["cohere:command-r7b-12-2024", "cohere", "Command R7B"],
  ["minimax:MiniMax-Text-01", "minimax", "MiniMax Text-01"],
  ["openai_compatible:configured", "openai_compatible", "Provedor OpenAI-compatible"],
  ["venice:configured", "venice", "Venice.ai (modelo configurado)"]
];

function availableModels(env) {
  return MODELS.filter(([, provider]) => {
    if (provider === "cloudflare") return Boolean(env.AI && env.DB);
    if (provider === "gemini" || provider === "antigravity") return Boolean(env.GEMINI_API_KEY);
    if (provider === "groq") return Boolean(env.GROQ_API_KEY);
    if (provider === "openrouter") return Boolean(env.OPENROUTER_API_KEY);
    if (provider === "cohere") return Boolean(env.COHERE_API_KEY);
    if (provider === "minimax") return Boolean(env.MINIMAX_API_KEY);
    if (provider === "openai_compatible") return Boolean(env.ALFRED_OPENAI_COMPATIBLE_BASE_URL && env.ALFRED_OPENAI_COMPATIBLE_API_KEY && env.ALFRED_OPENAI_COMPATIBLE_MODEL);
    if (provider === "venice") return Boolean(env.VENICE_API_KEY && env.VENICE_MODEL);
    return false;
  }).map(([model_id, provider, label]) => ({ model_id, provider, label }));
}

async function handleRecommendation(request, env, query) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const limited = await rateLimit(request, env, "learning-recommend:" + user.id, 30, 60);
  if (!limited.ok) return json({ error: "Limite de consultas atingido." }, 429);
  const normalized = String(query || "").trim();
  if (!normalized || normalized.length > 12000) {
    return json({ error: "Informe uma tarefa entre 1 e 12.000 caracteres." }, 400);
  }
  if (!env.DB) return json({ error: "D1 não está disponível." }, 503);
  try {
    const result = await recommendModel({ db:env.DB, query:normalized, availableModels:availableModels(env), userId:user.id });
    return json({ ...result, mode:"recommendation_only", dispatchChanged:false });
  } catch (error) {
    console.error("[ALFRED_LEARNING_RECOMMEND]", String(error?.message || error).slice(0,300));
    return json({ error:"Falha ao calcular recomendação." }, 500);
  }
}

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  return handleRecommendation(request, env, url.searchParams.get("q"));
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error:"Origem não autorizada." }, 403);
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error:"JSON inválido." }, 400);
  }
  return handleRecommendation(request, env, body?.q);
}
