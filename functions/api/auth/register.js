import { json, sameOrigin, hashPassword, createSession, rateLimit, verifyTurnstile } from "../../_auth.js";

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "Origem não permitida." }, 403);
  if (!env.DB) return json({ error: "Banco de dados não configurado." }, 503);
  const rate = await rateLimit(request, env, "register", 3, 3600);
  if (!rate.ok) return json({ error: "Muitas tentativas de cadastro. Aguarde o prazo indicado antes de tentar novamente." }, 429, rate.headers);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Dados inválidos." }, 400); }
  const name = String(body.name || "").trim().slice(0, 60);
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const avatarData = String(body.avatar_data || "");
  const countryRegion = String(body.country_region || "").trim().slice(0,12).toUpperCase();
  const preferredLanguage = ["pt-BR","en","es"].includes(String(body.preferred_language || "")) ? String(body.preferred_language) : "";
  const birthDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body.birth_date || "")) ? String(body.birth_date) : "";
  if (avatarData && (!/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(avatarData) || avatarData.length > 160000)) {
    return json({ error: "Imagem de perfil inválida. Use JPG, PNG ou WebP de até 120 KB." }, 400);
  }
  const captcha = await verifyTurnstile(request, env, body.turnstileToken);
  if (captcha.unavailable) return json({ error: "Proteção antirobô ainda não foi configurada. Tente mais tarde." }, 503);
  if (!captcha.ok) return json({ error: "Verificação antirobô inválida. Tente novamente." }, 403);
  if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 10 || password.length > 200) {
    return json({ error: "Informe nome, e-mail válido e senha com pelo menos 10 caracteres." }, 400);
  }
  const existing = await env.DB.prepare("SELECT id FROM users WHERE email = ?").bind(email).first();
  if (existing) return json({ error: "Já existe uma conta com este e-mail." }, 409);
  const id = crypto.randomUUID();
  const pass = await hashPassword(password);
  await env.DB.prepare("INSERT INTO users (id, email, name, password_hash, password_salt, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(id, email, name, pass.hash, pass.salt, new Date().toISOString()).run();
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS user_profiles (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      display_name TEXT,
      gender_identity TEXT,
      treatment TEXT,
      occupation TEXT,
      education TEXT,
      interests TEXT,
      goals TEXT,
      about TEXT,
      avatar_data TEXT,
      onboarding_completed INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    )
  `).run();
  const profileColumns = await env.DB.prepare("PRAGMA table_info(user_profiles)").all();
  if (!(profileColumns.results || []).some(column => column.name === "avatar_data")) {
    await env.DB.prepare("ALTER TABLE user_profiles ADD COLUMN avatar_data TEXT").run();
  }
  const contextColumns = await env.DB.prepare("PRAGMA table_info(user_profiles)").all();
  const contextNames = new Set((contextColumns.results || []).map(column => column.name));
  if (!contextNames.has("country_region")) await env.DB.prepare("ALTER TABLE user_profiles ADD COLUMN country_region TEXT").run();
  if (!contextNames.has("birth_date")) await env.DB.prepare("ALTER TABLE user_profiles ADD COLUMN birth_date TEXT").run();
  if (!contextNames.has("preferred_language")) await env.DB.prepare("ALTER TABLE user_profiles ADD COLUMN preferred_language TEXT").run();
  if (avatarData || countryRegion || birthDate || preferredLanguage) {
    await env.DB.prepare("INSERT INTO user_profiles (user_id, avatar_data, country_region, birth_date, preferred_language, updated_at) VALUES (?, ?, ?, ?, ?, ?)").bind(id, avatarData || null, countryRegion, birthDate, preferredLanguage, new Date().toISOString()).run();
  }
  const cookie = await createSession(id, env.DB);
  return json({ user: { id, email, name } }, 201, { "Set-Cookie": cookie });
}
