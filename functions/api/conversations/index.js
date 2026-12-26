import { json, sameOrigin, getUser, rateLimit } from "../../_auth.js";
export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rows = await env.DB.prepare("SELECT id, title, messages, updated_at FROM conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 50").bind(user.id).all();
  const conversations = (rows.results || []).map(r => ({ id: r.id, titulo: r.title, mensagens: JSON.parse(r.messages), updatedAt: r.updated_at }));
  const storage = await env.DB.prepare("SELECT COUNT(*) AS conversations, COALESCE(SUM(length(CAST(messages AS BLOB))), 0) AS bytes FROM conversations WHERE user_id = ?").bind(user.id).first();
  return json({ conversations, storage: { conversations: Number(storage.conversations || 0), bytes: Number(storage.bytes || 0) } });
}
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "Origem não permitida." }, 403);
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, `save:${user.id}`, 30, 60);
  if (!rate.ok) return json({ error: "Muitas gravações. Aguarde um pouco." }, 429, rate.headers);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Dados inválidos." }, 400); }
  const id = String(body.id || "");
  const title = String(body.title || "Conversa").slice(0, 100);
  const messages = Array.isArray(body.messages) ? body.messages.slice(-200) : null;
  if (!/^[a-f0-9-]{20,40}$/i.test(id) || !messages || JSON.stringify(messages).length > 500000) return json({ error: "Conversa inválida ou muito grande." }, 400);
  const now = new Date().toISOString();
  try {
    await env.DB.prepare(`INSERT INTO conversations (id, user_id, title, messages, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET title = excluded.title, messages = excluded.messages, updated_at = excluded.updated_at WHERE conversations.user_id = excluded.user_id`).bind(id, user.id, title, JSON.stringify(messages), now, now).run();
    return json({ ok: true, id, synced: true });
  } catch (error) {
    const detail = String(error?.message || error).slice(0, 280);
    const writeQuota = /D1_ERROR/i.test(detail) && /daily row write limit/i.test(detail);
    return json({
      ok: false,
      synced: false,
      error: writeQuota
        ? "A resposta foi gerada, mas a sincronização da conversa está temporariamente pausada porque a franquia diária de gravações do banco foi atingida."
        : "A conversa não pôde ser sincronizada.",
      detail,
      code: writeQuota ? "D1_DAILY_WRITE_LIMIT" : "CONVERSATION_SYNC_FAILED",
    }, writeQuota ? 503 : 502);
  }
}


export async function onRequestDelete({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "Origem não permitida." }, 403);
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  await env.DB.prepare("DELETE FROM conversations WHERE user_id = ?").bind(user.id).run();
  return json({ ok: true });
}
