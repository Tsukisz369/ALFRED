import { json, sameOrigin, hashPassword, createSession, rateLimit, verifyTurnstile } from "../../_auth.js";

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "Origem não permitida." }, 403);
  if (!env.DB) return json({ error: "Banco de dados não configurado." }, 503);
  const rate = await rateLimit(request, env, "register", 3, 3600);
  if (!rate.ok) return json({ error: "Muitas tentativas de cadastro. Tente novamente em uma hora." }, 429);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Dados inválidos." }, 400); }
  const name = String(body.name || "").trim().slice(0, 60);
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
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
  const cookie = await createSession(id, env.DB);
  return json({ user: { id, email, name } }, 201, { "Set-Cookie": cookie });
}
