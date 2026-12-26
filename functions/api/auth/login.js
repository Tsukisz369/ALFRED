import { json, sameOrigin, hashPassword, createSession, rateLimit } from "../../_auth.js";
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "Origem não permitida." }, 403);
  if (!env.DB) return json({ error: "Banco de dados não configurado." }, 503);
  const rate = await rateLimit(request, env, "login", 10, 900);
  if (!rate.ok) return json({ error: "Muitas tentativas de login. Aguarde o prazo indicado antes de tentar novamente." }, 429, rate.headers);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Dados inválidos." }, 400); }
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const user = await env.DB.prepare("SELECT id, email, name, password_hash, password_salt FROM users WHERE email = ?").bind(email).first();
  if (!user) return json({ error: "E-mail ou senha incorretos." }, 401);
  const candidate = await hashPassword(password, user.password_salt);
  let diff = 0;
  for (let i = 0; i < candidate.hash.length; i++) diff |= candidate.hash.charCodeAt(i) ^ user.password_hash.charCodeAt(i);
  if (diff !== 0) return json({ error: "E-mail ou senha incorretos." }, 401);
  const cookie = await createSession(user.id, env.DB);
  return json({ user: { id: user.id, email: user.email, name: user.name } }, 200, { "Set-Cookie": cookie });
}
