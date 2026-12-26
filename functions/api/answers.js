import { json, sameOrigin, getUser, rateLimit } from "../_auth.js";
import { isAnswerCacheQuestionRestricted, isSafeAnswerCacheEntry, isSafeAnswerCacheWrite } from "../_answer-cache-policy.js";

function clean(value, limit) { return String(value ?? "").trim().slice(0, limit); }
function normalizeQuestion(value) {
  return String(value || "").toLocaleLowerCase("pt-BR").normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ").trim();
}
async function hashQuestion(value) {
  const bytes = new TextEncoder().encode(normalizeQuestion(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, "0")).join("");
}

export async function discardUnsafeCachedAnswer(db, userId, questionHash, row, allowStrictNlu = false) {
  if (isSafeAnswerCacheEntry({ question:row?.question, answer:row?.answer, model:row?.model, provider:row?.provider, fallback:false }, { allowStrictNlu })) return false;
  await db.prepare("DELETE FROM alfred_answer_cache WHERE user_id=? AND question_hash=?").bind(userId, questionHash).run();
  return true;
}

export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, `answer-cache-read:${user.id}`, 90, 60);
  if (!rate.ok) return json({ error: "Muitas consultas à memória de respostas." }, 429, rate.headers);
  try {
    const url = new URL(request.url);
    const question = clean(url.searchParams.get("q"), 1000);
    const allowStrictNlu = url.searchParams.get("allowStrictNlu") === "true";
    if (question.length < 4 || isAnswerCacheQuestionRestricted(question)) return json({ hit: false, skipped: true, reason: "personal_or_temporal_question" });
    const hash = await hashQuestion(question);
    const row = await env.DB.prepare(`SELECT question,answer,model,provider,sources_json,created_at
      FROM alfred_answer_cache WHERE user_id=? AND question_hash=?
      AND julianday(created_at) >= julianday('now','-14 days') LIMIT 1`).bind(user.id, hash).first();
    if (!row) return json({ hit: false });
    if (await discardUnsafeCachedAnswer(env.DB, user.id, hash, row, allowStrictNlu)) {
      return json({ hit:false, discarded:true });
    }
    let sources = [];
    try { sources = JSON.parse(row.sources_json || "[]"); } catch {}
    return json({ hit: true, text: row.answer, model: row.model, provider: row.provider, sources, cachedAt: row.created_at });
  } catch (error) {
    return json({ error: "Não foi possível consultar as respostas anteriores.", detail: error.message }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "Origem não permitida." }, 403);
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, `answer-cache-write:${user.id}`, 120, 3600);
  if (!rate.ok) return json({ error: "Limite de gravações da memória de respostas atingido." }, 429, rate.headers);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Dados inválidos." }, 400); }
  const question = clean(body.question, 1000);
  const answer = clean(body.answer, 24000);
  const model = clean(body.model, 140);
  const provider = clean(body.provider, 80).toLowerCase();
  const fallback = body.fallback === true;
  const status = body.status == null ? 200 : Number(body.status);
  const sources = Array.isArray(body.sources) ? body.sources.slice(0, 8) : [];
  if (question.length < 4 || answer.length < 10) return json({ error: "Pergunta ou resposta insuficiente para armazenar." }, 400);
  if (!isSafeAnswerCacheWrite({ question, answer, model, provider, fallback, status })) return json({ ok:true, skipped:true, reason:"unsafe_answer" });
  if (/\b(api[_ -]?key|senha|password|token secreto|chave privada)\b/i.test(question)) return json({ ok: true, skipped: true });
  try {
    const now = new Date().toISOString();
    const hash = await hashQuestion(question);
    await env.DB.prepare(`INSERT INTO alfred_answer_cache
      (id,user_id,question_hash,question,answer,model,provider,sources_json,created_at,last_used_at,hits)
      VALUES (?,?,?,?,?,?,?,?,?,?,0)
      ON CONFLICT(user_id,question_hash) DO UPDATE SET
      question=excluded.question,answer=excluded.answer,model=excluded.model,provider=excluded.provider,
      sources_json=excluded.sources_json,created_at=excluded.created_at,last_used_at=excluded.last_used_at,hits=0`)
      .bind(crypto.randomUUID(), user.id, hash, question, answer, model, provider, JSON.stringify(sources).slice(0, 9000), now, now).run();
    return json({ ok: true, stored: true }, 201);
  } catch (error) {
    return json({ error: "Não foi possível guardar a resposta.", detail: error.message }, 500);
  }
}
