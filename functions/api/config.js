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
  });
}
