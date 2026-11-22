import { json } from "../_auth.js";
export async function onRequestGet({ env }) {
  return json({
    turnstileSiteKey: env.TURNSTILE_SITE_KEY || null,
    supabaseUrl: env.SUPABASE_URL || null,
    supabaseAnonKey: env.SUPABASE_ANON_KEY || null,
    externalAuthEnabled: Boolean(env.SUPABASE_URL && env.SUPABASE_ANON_KEY),
  });
}
