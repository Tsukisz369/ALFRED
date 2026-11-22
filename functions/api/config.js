import { json } from "../_auth.js";
export async function onRequestGet({ env }) {
  const providers = String(env.SUPABASE_ENABLED_PROVIDERS || "").split(",").map(x=>x.trim().toLowerCase()).filter(x=>["google","apple","facebook","twitter"].includes(x));
  return json({
    turnstileSiteKey: env.TURNSTILE_SITE_KEY || null,
    supabaseUrl: env.SUPABASE_URL || null,
    supabaseAnonKey: env.SUPABASE_ANON_KEY || null,
    externalAuthEnabled: Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY),
    externalAuthProviders: providers,
    phoneAuthEnabled: String(env.SUPABASE_PHONE_ENABLED || "").toLowerCase() === "true",
    configuredProviders: {
      gemini: Boolean(env.GEMINI_API_KEY), groq: Boolean(env.GROQ_API_KEY),
      openrouter: Boolean(env.OPENROUTER_API_KEY), minimax: Boolean(env.MINIMAX_API_KEY),
      cohere: Boolean(env.COHERE_API_KEY), deepseek: Boolean(env.DEEPSEEK_API_KEY),
      openai: Boolean(env.OPENAI_API_KEY),
    },
  });
}
