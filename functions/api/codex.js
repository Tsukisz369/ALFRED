import { json, sameOrigin, getUser, rateLimit } from "../_auth.js";

const MAX_JSON = 180000;
function clean(value, max) { return String(value ?? "").trim().slice(0, max); }
function parseArray(value, maxChars) {
  if (typeof value !== "string" || value.length > maxChars) return null;
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : null; } catch { return null; }
}

export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const limit = await rateLimit(request, env, "codex-session-read:" + user.id, 60, 60);
  if (!limit.ok) return json({ error: "Muitas consultas às sessões do Codex." }, 429);
  const url = new URL(request.url);
  const id = clean(url.searchParams.get("id"), 80);
  try {
    if (id) {
      const row = await env.DB.prepare("SELECT id,repository,branch,pull_request,history_json,files_json,created_at,updated_at FROM alfred_codex_sessions WHERE id=? AND user_id=?").bind(id, user.id).first();
      if (!row) return json({ error: "Sessão não encontrada." }, 404);
      return json({ session: { ...row, history: parseArray(row.history_json, MAX_JSON) || [], files: parseArray(row.files_json, MAX_JSON) || [] } });
    }
    const rows = await env.DB.prepare("SELECT id,repository,branch,pull_request,created_at,updated_at FROM alfred_codex_sessions WHERE user_id=? ORDER BY updated_at DESC LIMIT 30").bind(user.id).all();
    return json({ sessions: rows.results || [] });
  } catch (error) { return json({ error: "Não foi possível consultar as sessões do Codex.", detail: String(error.message || error).slice(0, 180) }, 500); }
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "Origem não permitida." }, 403);
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const limit = await rateLimit(request, env, "codex-session-write:" + user.id, 60, 3600);
  if (!limit.ok) return json({ error: "Limite de gravações das sessões do Codex atingido." }, 429);
  let body;
  try { body = await request.json(); } catch { return json({ error: "JSON inválido." }, 400); }
  const id = clean(body.id, 80) || crypto.randomUUID();
  const repository = clean(body.repository, 180);
  const branch = clean(body.branch, 200);
  const pullRequest = Number.isInteger(Number(body.pull_request)) && Number(body.pull_request) > 0 ? Number(body.pull_request) : null;
  const history = Array.isArray(body.history) ? body.history.slice(-60) : [];
  const files = Array.isArray(body.files) ? body.files.slice(0, 20) : [];
  const historyJson = JSON.stringify(history);
  const filesJson = JSON.stringify(files);
  if (!repository || !branch || historyJson.length + filesJson.length > MAX_JSON) return json({ error: "Sessão inválida ou acima do limite de 180 KB." }, 413);
  if (history.some(item => !item || typeof item.role !== "string" || !["user", "assistant"].includes(item.role) || typeof item.content !== "string" || item.content.length > 12000)) return json({ error: "Histórico inválido." }, 400);
  if (files.some(item => !item || typeof item.path !== "string" || item.path.length > 400 || typeof item.content !== "string" || item.content.length > 300000)) return json({ error: "Contexto de arquivos inválido." }, 400);
  const now = new Date().toISOString();
  try {
    await env.DB.prepare("INSERT INTO alfred_codex_sessions(id,user_id,repository,branch,pull_request,history_json,files_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET repository=excluded.repository,branch=excluded.branch,pull_request=excluded.pull_request,history_json=excluded.history_json,files_json=excluded.files_json,updated_at=excluded.updated_at WHERE alfred_codex_sessions.user_id=excluded.user_id")
      .bind(id, user.id, repository, branch, pullRequest, historyJson, filesJson, now, now).run();
    const row = await env.DB.prepare("SELECT id,repository,branch,pull_request,created_at,updated_at FROM alfred_codex_sessions WHERE id=? AND user_id=?").bind(id, user.id).first();
    if (!row) return json({ error: "A sessão não pertence a esta conta." }, 403);
    return json({ ok: true, session: row }, 201);
  } catch (error) { return json({ error: "Não foi possível salvar a sessão do Codex.", detail: String(error.message || error).slice(0, 180) }, 500); }
}

export async function onRequestDelete({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "Origem não permitida." }, 403);
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  let body;
  try { body = await request.json(); } catch { return json({ error: "JSON inválido." }, 400); }
  const id = clean(body.id, 80);
  if (!id) return json({ error: "ID da sessão ausente." }, 400);
  await env.DB.prepare("DELETE FROM alfred_codex_sessions WHERE id=? AND user_id=?").bind(id, user.id).run();
  return json({ ok: true });
}
