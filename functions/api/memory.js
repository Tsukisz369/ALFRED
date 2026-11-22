import { json, sameOrigin, getUser, rateLimit } from "../_auth.js";

const CATEGORIES = new Set(["identity","preference","project","decision","fact","goal","lesson","workflow"]);
const EVENT_TYPES = new Set(["interaction","milestone","decision","error","learning","deployment","test","task","note"]);
const TASK_TYPES = new Set(["weekly_review","integration_audit","knowledge_review","project_checkpoint","memory_maintenance"]);

async function ensure(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS alfred_memories (
    id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category TEXT NOT NULL,content TEXT NOT NULL,source_type TEXT NOT NULL DEFAULT 'user',
    source_ref TEXT,confidence INTEGER NOT NULL DEFAULT 3,status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,updated_at TEXT NOT NULL,last_used_at TEXT
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS alfred_events (
    id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL,title TEXT NOT NULL,detail TEXT NOT NULL DEFAULT '',
    metadata_json TEXT,source TEXT NOT NULL DEFAULT 'alfred',created_at TEXT NOT NULL
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS alfred_feedback (
    id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    rating TEXT NOT NULL,model TEXT,context_label TEXT,correction TEXT,created_at TEXT NOT NULL
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS alfred_social_preferences (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    tone TEXT NOT NULL DEFAULT 'natural',detail_level TEXT NOT NULL DEFAULT 'balanced',
    initiative TEXT NOT NULL DEFAULT 'medium',humor TEXT NOT NULL DEFAULT 'subtle',updated_at TEXT NOT NULL
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS alfred_tasks (
    id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    task_type TEXT NOT NULL,title TEXT NOT NULL,cadence TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,next_run_at TEXT NOT NULL,last_run_at TEXT,
    created_at TEXT NOT NULL,updated_at TEXT NOT NULL
  )`).run();
}

function clean(value, limit) { return String(value ?? "").trim().slice(0, limit); }
function nextRun(cadence, now = Date.now()) {
  const delta = cadence === "daily" ? 86400000 : 7 * 86400000;
  return new Date(now + delta).toISOString();
}

export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, `memory-read:${user.id}`, 60, 60);
  if (!rate.ok) return json({ error: "Muitas consultas à memória. Aguarde um pouco." }, 429);
  try {
    await ensure(env.DB);
    const url = new URL(request.url);
    const q = clean(url.searchParams.get("q"), 220).toLocaleLowerCase("pt-BR");
    const stop = new Set(["que","para","com","uma","uns","das","dos","por","sua","seu","como","mais","sobre","isso","esse","essa","the","and","from","this","that"]);
    const terms = [...new Set(q.split(/[^\\p{L}\\p{N}]+/u).filter(term => term.length > 2 && !stop.has(term))].slice(0, 8);
    let memories;
    if (terms.length) {
      const where = terms.map(() => "(content LIKE ? OR category LIKE ?)").join(" OR ");
      const binds = [user.id, ...terms.flatMap(term => [`%${term}%`, `%${term}%`])];
      memories = await env.DB.prepare(`SELECT id,category,content,source_type,source_ref,confidence,created_at,updated_at,last_used_at
        FROM alfred_memories WHERE user_id=? AND status='active' AND (${where})
        ORDER BY confidence DESC,updated_at DESC LIMIT 30`).bind(...binds).all();
    } else {
      memories = await env.DB.prepare("SELECT id,category,content,source_type,source_ref,confidence,created_at,updated_at,last_used_at FROM alfred_memories WHERE user_id=? AND status='active' ORDER BY confidence DESC,updated_at DESC LIMIT 30").bind(user.id).all();
    }
    const events = await env.DB.prepare("SELECT id,event_type,title,detail,source,created_at FROM alfred_events WHERE user_id=? ORDER BY created_at DESC LIMIT 40").bind(user.id).all();
    const feedback = await env.DB.prepare("SELECT id,rating,model,context_label,correction,created_at FROM alfred_feedback WHERE user_id=? ORDER BY created_at DESC LIMIT 20").bind(user.id).all();
    const tasks = await env.DB.prepare("SELECT id,task_type,title,cadence,active,next_run_at,last_run_at FROM alfred_tasks WHERE user_id=? ORDER BY created_at DESC LIMIT 30").bind(user.id).all();
    let preferences = await env.DB.prepare("SELECT tone,detail_level,initiative,humor,updated_at FROM alfred_social_preferences WHERE user_id=?").bind(user.id).first();
    if (!preferences) preferences = { tone: "natural", detail_level: "balanced", initiative: "medium", humor: "subtle" };
    return json({ memories: memories.results || [], events: events.results || [], feedback: feedback.results || [], tasks: tasks.results || [], preferences });
  } catch (error) {
    return json({ error: "Não foi possível consultar a memória.", detail: error.message }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "Origem não permitida." }, 403);
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, `memory-write:${user.id}`, 40, 3600);
  if (!rate.ok) return json({ error: "Limite de registros atingido." }, 429);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Dados inválidos." }, 400); }
  try {
    await ensure(env.DB);
    const now = new Date().toISOString();
    if (body.action === "remember") {
      const category = CATEGORIES.has(body.category) ? body.category : "fact";
      const content = clean(body.content, 1800);
      if (content.length < 5) return json({ error: "A memória precisa ter ao menos 5 caracteres." }, 400);
      const confidence = Math.max(1, Math.min(5, Number(body.confidence) || 3));
      const id = crypto.randomUUID();
      await env.DB.prepare("INSERT INTO alfred_memories (id,user_id,category,content,source_type,source_ref,confidence,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
        .bind(id,user.id,category,content,clean(body.source_type || "user",30),clean(body.source_ref,500)||null,confidence,"active",now,now).run();
      await env.DB.prepare("INSERT INTO alfred_events (id,user_id,event_type,title,detail,source,created_at) VALUES (?,?,?,?,?,?,?)")
        .bind(crypto.randomUUID(),user.id,"learning","Memória registrada",category+": "+content.slice(0,240),"user",now).run();
      return json({ ok: true, memory: { id, category, content, confidence, created_at: now } }, 201);
    }
    if (body.action === "event") {
      const title = clean(body.title, 120), detail = clean(body.detail, 1000);
      const eventType = EVENT_TYPES.has(body.event_type) ? body.event_type : "note";
      if (title.length < 3) return json({ error: "Informe um título para o registro." }, 400);
      let metadata = null;
      if (body.metadata && typeof body.metadata === "object") {
        metadata = JSON.stringify(body.metadata).slice(0, 1500);
      }
      const id = crypto.randomUUID();
      await env.DB.prepare("INSERT INTO alfred_events (id,user_id,event_type,title,detail,metadata_json,source,created_at) VALUES (?,?,?,?,?,?,?,?)")
        .bind(id,user.id,eventType,title,detail,metadata,clean(body.source || "alfred",30),now).run();
      return json({ ok: true, id, created_at: now }, 201);
    }
    if (body.action === "feedback") {
      const rating = ["like","dislike","correction"].includes(body.rating) ? body.rating : null;
      if (!rating) return json({ error: "Avaliação inválida." }, 400);
      const id = crypto.randomUUID();
      const correction = clean(body.correction, 3000);
      await env.DB.prepare("INSERT INTO alfred_feedback (id,user_id,rating,model,context_label,correction,created_at) VALUES (?,?,?,?,?,?,?)")
        .bind(id,user.id,rating,clean(body.model,100)||null,clean(body.context_label,300)||null,correction||null,now).run();
      if (rating === "correction" && correction) {
        await env.DB.prepare("INSERT INTO alfred_events (id,user_id,event_type,title,detail,source,created_at) VALUES (?,?,?,?,?,?,?)")
          .bind(crypto.randomUUID(),user.id,"learning","Correção recebida",correction.slice(0,500),"user",now).run();
      }
      return json({ ok: true, id }, 201);
    }
    if (body.action === "preferences") {
      const tone = ["natural","formal","casual"].includes(body.tone) ? body.tone : "natural";
      const detail = ["concise","balanced","detailed"].includes(body.detail_level) ? body.detail_level : "balanced";
      const initiative = ["low","medium","high"].includes(body.initiative) ? body.initiative : "medium";
      const humor = ["off","subtle","playful"].includes(body.humor) ? body.humor : "subtle";
      await env.DB.prepare(`INSERT INTO alfred_social_preferences (user_id,tone,detail_level,initiative,humor,updated_at)
        VALUES (?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET tone=excluded.tone,detail_level=excluded.detail_level,
        initiative=excluded.initiative,humor=excluded.humor,updated_at=excluded.updated_at`)
        .bind(user.id,tone,detail,initiative,humor,now).run();
      return json({ ok: true, preferences: { tone, detail_level: detail, initiative, humor, updated_at: now } });
    }
    if (body.action === "task") {
      const taskType = TASK_TYPES.has(body.task_type) ? body.task_type : null;
      const title = clean(body.title, 120), cadence = body.cadence === "daily" ? "daily" : body.cadence === "weekly" ? "weekly" : null;
      if (!taskType || title.length < 3 || !cadence) return json({ error: "Tarefa, título ou frequência inválidos." }, 400);
      const id = crypto.randomUUID();
      const when = nextRun(cadence);
      await env.DB.prepare("INSERT INTO alfred_tasks (id,user_id,task_type,title,cadence,active,next_run_at,created_at,updated_at) VALUES (?,?,?,?,?,1,?,?,?)")
        .bind(id,user.id,taskType,title,cadence,when,now,now).run();
      return json({ ok: true, task: { id, task_type: taskType, title, cadence, active: 1, next_run_at: when } }, 201);
    }
    return json({ error: "Ação desconhecida." }, 400);
  } catch (error) {
    return json({ error: "Não foi possível salvar o registro.", detail: error.message }, 500);
  }
}

export async function onRequestDelete({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "Origem não permitida." }, 403);
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Dados inválidos." }, 400); }
  const id = clean(body.id, 80), kind = body.kind;
  const table = kind === "memory" ? "alfred_memories" : kind === "event" ? "alfred_events" : kind === "task" ? "alfred_tasks" : null;
  if (!table || !id) return json({ error: "Tipo ou identificador inválido." }, 400);
  try {
    const result = await env.DB.prepare(`DELETE FROM ${table} WHERE id=? AND user_id=?`).bind(id,user.id).run();
    return json({ ok: true, deleted: Number(result.meta?.changes || 0) });
  } catch (error) { return json({ error: "Não foi possível apagar o registro.", detail: error.message }, 500); }
}
