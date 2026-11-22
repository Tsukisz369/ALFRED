import { json, sameOrigin, getUser, rateLimit } from "../_auth.js";

async function ensure(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS alfred_answer_cache (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    question_hash TEXT NOT NULL,
    question TEXT NOT NULL,
    answer TEXT NOT NULL,
    model TEXT,
    sources_json TEXT,
    created_at TEXT NOT NULL,
    last_used_at TEXT,
    hits INTEGER NOT NULL DEFAULT 0,
    UNIQUE(user_id, question_hash)
  )`).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS alfred_answer_cache_user_date_idx ON alfred_answer_cache(user_id,created_at DESC)").run();
}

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

export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, `answer-cache-read:${user.id}`, 90, 60);
  if (!rate.ok) return json({ error: "Muitas consultas à memória de respostas." }, 429);
  try {
    await ensure(env.DB);
    const question = clean(new URL(request.url).searchParams.get("q"), 1000);
    if (question.length < 4) return json({ hit: false });
    const hash = await hashQuestion(question);
    const row = await env.DB.prepare(`SELECT question,answer,model,sources_json,created_at
      FROM alfred_answer_cache WHERE user_id=? AND question_hash=?
      AND julianday(created_at) >= julianday('now','-14 days') LIMIT 1`).bind(user.id, hash).first();
    if (!row) return json({ hit: false });
    await env.DB.prepare("UPDATE alfred_answer_cache SET hits=hits+1,last_used_at=? WHERE user_id=? AND question_hash=?")
      .bind(new Date().toISOString(), user.id, hash).run();
    let sources = [];
    try { sources = JSON.parse(row.sources_json || "[]"); } catch {}
    return json({ hit: true, text: row.answer, model: row.model || "alfred-answer-memory", sources, cachedAt: row.created_at });
  } catch (error) {
    return json({ error: "Não foi possível consultar as respostas anteriores.", detail: error.message }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "Origem não permitida." }, 403);
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, `answer-cache-write:${user.id}`, 120, 3600);
  if (!rate.ok) return json({ error: "Limite de gravações da memória de respostas atingido." }, 429);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Dados inválidos." }, 400); }
  const question = clean(body.question, 1000);
  const answer = clean(body.answer, 24000);
  const model = clean(body.model, 140);
  const sources = Array.isArray(body.sources) ? body.sources.slice(0, 8) : [];
  if (question.length < 4 || answer.length < 10) return json({ error: "Pergunta ou resposta insuficiente para armazenar." }, 400);
  if (/\b(api[_ -]?key|senha|password|token secreto|chave privada)\b/i.test(question)) return json({ ok: true, skipped: true });
  try {
    await ensure(env.DB);
    const now = new Date().toISOString();
    const hash = await hashQuestion(question);
    await env.DB.prepare(`INSERT INTO alfred_answer_cache
      (id,user_id,question_hash,question,answer,model,sources_json,created_at,last_used_at,hits)
      VALUES (?,?,?,?,?,?,?,?,?,0)
      ON CONFLICT(user_id,question_hash) DO UPDATE SET
      question=excluded.question,answer=excluded.answer,model=excluded.model,
      sources_json=excluded.sources_json,created_at=excluded.created_at,last_used_at=excluded.last_used_at,hits=0`)
      .bind(crypto.randomUUID(), user.id, hash, question, answer, model || null, JSON.stringify(sources).slice(0, 9000), now, now).run();
    return json({ ok: true, stored: true }, 201);
  } catch (error) {
    return json({ error: "Não foi possível guardar a resposta.", detail: error.message }, 500);
  }
}
