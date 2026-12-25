import { json } from "../_auth.js";
export async function onRequestGet({ env }) {
  const providers = [...new Set(String(env.SUPABASE_ENABLED_PROVIDERS || "").split(",").map(x=>x.trim().toLowerCase()).map(x=>x==="twitter"?"x":x).filter(x=>["google","facebook","x","github","discord"].includes(x)))];
  return json({
    turnstileSiteKey: env.TURNSTILE_SITE_KEY || null,
    supabaseUrl: env.SUPABASE_URL || null,
    supabaseAnonKey: env.SUPABASE_ANON_KEY || null,
    externalAuthEnabled: Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY),
    externalAuthProviders: providers,
    phoneAuthEnabled: String(env.SUPABASE_PHONE_ENABLED || "").toLowerCase() === "true",
    configuredProviders: {
      gemini: Boolean(env.GEMINI_API_KEY), antigravity: Boolean(env.GEMINI_API_KEY), groq: Boolean(env.GROQ_API_KEY),
      openrouter: Boolean(env.OPENROUTER_API_KEY), minimax: Boolean(env.MINIMAX_API_KEY),
      cohere: Boolean(env.COHERE_API_KEY), cloudflare: Boolean(env.AI && typeof env.AI.run === "function"),
      omniroute: Boolean(env.OMNIROUTE_API_KEY && env.OMNIROUTE_BASE_URL),
      openai_compatible: Boolean(env.ALFRED_OPENAI_COMPATIBLE_API_KEY && env.ALFRED_OPENAI_COMPATIBLE_BASE_URL && env.ALFRED_OPENAI_COMPATIBLE_MODEL),
      venice: Boolean(env.VENICE_API_KEY),
    },
    context7Configured: Boolean(env.CONTEXT7_API_KEY),
    context7ApiKeyConfigured: Boolean(env.CONTEXT7_API_KEY),
  });
}
