import { json, sameOrigin, createSession, rateLimit } from "../../_auth.js";

async function ensureIdentityTable(db) {
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS auth_identities (
      provider TEXT NOT NULL,
      subject TEXT NOT NULL,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY(provider, subject)
    )
  `).run();
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "Origem não permitida." }, 403);
  const rate = await rateLimit(request, env, "supabase-login", 20, 60);
  if (!rate.ok) return json({ error: "Muitas tentativas de autenticação. Aguarde um minuto." }, 429, rate.headers);
  if (!env.DB || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    return json({ error: "Login externo ainda não foi configurado no Cloudflare." }, 503);
  }
  let body;
  try { body = await request.json(); } catch { return json({ error: "Dados inválidos." }, 400); }
  const accessToken = String(body.access_token || "");
  if (accessToken.length < 40 || accessToken.length > 12000) return json({ error: "Token de autenticação inválido." }, 400);

  let identity;
  try {
    const response = await fetch(env.SUPABASE_URL.replace(/\/$/, "") + "/auth/v1/user", {
      headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: "Bearer " + accessToken },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) return json({ error: "A sessão externa não pôde ser validada." }, 401);
    identity = await response.json();
  } catch {
    return json({ error: "Não foi possível validar a sessão externa." }, 502);
  }

  if (!identity?.id) return json({ error: "Identidade externa inválida." }, 401);
  await ensureIdentityTable(env.DB);
  const identities = Array.isArray(identity.identities) ? identity.identities : [];
  const provider = String(identity.app_metadata?.provider || identities[0]?.provider || (identity.phone ? "phone" : "external")).slice(0, 40);
  const subject = String(identity.id);
  const linked = await env.DB.prepare("SELECT users.id, users.email, users.name FROM auth_identities JOIN users ON users.id=auth_identities.user_id WHERE provider=? AND subject=?").bind(provider, subject).first();

  let user = linked;
  if (!user) {
    const emailVerified = Boolean(identity.email && (identity.email_confirmed_at || identity.confirmed_at));
    const email = emailVerified
      ? String(identity.email).trim().toLowerCase()
      : "external-" + subject.replace(/[^a-z0-9]/gi, "").toLowerCase() + "@accounts.alfred.invalid";
    const name = String(identity.user_metadata?.full_name || identity.user_metadata?.name || identity.user_metadata?.display_name || identity.phone || (emailVerified ? email.split("@")[0] : "Usuário Alfred")).slice(0, 60);
    user = await env.DB.prepare("SELECT id, email, name FROM users WHERE email=?").bind(email).first();
    if (!user) {
      const id = crypto.randomUUID();
      const placeholder = crypto.randomUUID().replace(/-/g, "");
      await env.DB.prepare("INSERT INTO users (id,email,name,password_hash,password_salt,created_at) VALUES (?,?,?,?,?,?)")
        .bind(id, email, name, placeholder, crypto.randomUUID().replace(/-/g, ""), new Date().toISOString()).run();
      user = { id, email, name };
    }
    await env.DB.prepare("INSERT OR IGNORE INTO auth_identities (provider,subject,user_id,created_at) VALUES (?,?,?,?)")
      .bind(provider, subject, user.id, new Date().toISOString()).run();
  }

  const cookie = await createSession(user.id, env.DB);
  return json({ user: { id: user.id, email: user.email, name: user.name } }, 200, { "Set-Cookie": cookie });
}
