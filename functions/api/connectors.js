import { json, getUser, rateLimit } from "../_auth.js";

async function hasRow(db, table, userId) {
  const allowed = new Set(["github_connections", "drive_connections", "home_integrations", "gmail_connections"]);
  if (!allowed.has(table)) return false;
  const exists = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").bind(table).first();
  if (!exists) return false;
  const row = await db.prepare("SELECT 1 AS connected FROM " + table + " WHERE user_id=? LIMIT 1").bind(userId).first();
  return Boolean(row);
}
export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, "connectors:" + user.id, 30, 60);
  if (!rate.ok) return json({ error: "Muitas consultas ao hub de conectores." }, 429, rate.headers);
  const [github, drive, home, gmail] = await Promise.all([
    hasRow(env.DB, "github_connections", user.id),
    hasRow(env.DB, "drive_connections", user.id),
    hasRow(env.DB, "home_integrations", user.id),
    hasRow(env.DB, "gmail_connections", user.id)
  ]);
  const connectors = [
    { id: "github", name: "GitHub", status: github ? "connected" : env.GITHUB_TOKEN_ENCRYPTION_KEY ? "not_connected" : "not_configured", endpoint: "/api/github", credential: "GITHUB_TOKEN_ENCRYPTION_KEY + conexão GitHub por usuário" },
    { id: "google_drive", name: "Google Drive", status: drive ? "connected" : env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.DRIVE_TOKEN_ENCRYPTION_KEY ? "not_connected" : "not_configured", endpoint: "/api/drive", credential: "GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, DRIVE_TOKEN_ENCRYPTION_KEY" },
    { id: "gmail", name: "Gmail", status: gmail ? "connected" : env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GMAIL_TOKEN_ENCRYPTION_KEY ? "not_connected" : "not_configured", endpoint: "/api/gmail", credential: "GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GMAIL_TOKEN_ENCRYPTION_KEY" },
    { id: "youtube", name: "YouTube", status: env.YOUTUBE_API_KEY ? "configured" : "not_configured", endpoint: "/api/youtube", credential: "YOUTUBE_API_KEY" },
    { id: "web_search", name: "Busca web", status: "available", endpoint: "/api/search", credential: "Provedores já configurados no Alfred" },
    { id: "context7", name: "Context7", status: env.CONTEXT7_API_KEY ? "configured" : "not_configured", endpoint: "tool:context7", credential: "CONTEXT7_API_KEY" },
    { id: "openai_compatible", name: "Provedor OpenAI-compatible", status: env.ALFRED_OPENAI_COMPATIBLE_BASE_URL && env.ALFRED_OPENAI_COMPATIBLE_API_KEY && env.ALFRED_OPENAI_COMPATIBLE_MODEL ? "configured" : "not_configured", endpoint: "/api/chat", credential: "ALFRED_OPENAI_COMPATIBLE_BASE_URL, ALFRED_OPENAI_COMPATIBLE_API_KEY, ALFRED_OPENAI_COMPATIBLE_MODEL" },
    { id: "venice", name: "Venice.ai", status: env.VENICE_API_KEY ? "configured" : "not_configured", endpoint: "/api/chat", credential: "VENICE_API_KEY, VENICE_BASE_URL (opcional), VENICE_MODEL (opcional; padrão default)" },
    { id: "home_assistant", name: "Home Assistant", status: home ? "connected" : env.HOME_INTEGRATION_ENCRYPTION_KEY && env.ALFRED_HOME_ALLOWED_HOSTS ? "not_connected" : "not_configured", endpoint: "/api/home", credential: "HOME_INTEGRATION_ENCRYPTION_KEY, ALFRED_HOME_ALLOWED_HOSTS + conexão por usuário" },
    { id: "library", name: "Biblioteca Alfred", status: "available", endpoint: "/api/library", credential: "D1 por usuário" }
  ];
  return json({ connectors, userScoped: true, secretsExposed: false, timestamp: new Date().toISOString() });
}
