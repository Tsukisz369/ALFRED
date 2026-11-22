import { json, sameOrigin, getUser, rateLimit, sessionCookie } from "../_auth.js";

async function ensureOptionalTables(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS user_profiles (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    display_name TEXT,gender_identity TEXT,treatment TEXT,occupation TEXT,education TEXT,
    interests TEXT,goals TEXT,about TEXT,onboarding_completed INTEGER NOT NULL DEFAULT 0,updated_at TEXT NOT NULL
  )`).run();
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
    task_type TEXT NOT NULL,title TEXT NOT NULL,cadence TEXT NOT NULL,active INTEGER NOT NULL DEFAULT 1,
    next_run_at TEXT NOT NULL,last_run_at TEXT,created_at TEXT NOT NULL,updated_at TEXT NOT NULL
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS user_files (
    id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,mime TEXT NOT NULL,size INTEGER NOT NULL,storage_key TEXT NOT NULL,created_at TEXT NOT NULL
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS github_connections (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    repo_owner TEXT NOT NULL,repo_name TEXT NOT NULL,default_branch TEXT NOT NULL,
    encrypted_token TEXT NOT NULL,iv TEXT NOT NULL,updated_at TEXT NOT NULL
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS drive_connections (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    folder_id TEXT NOT NULL,encrypted_tokens TEXT NOT NULL,iv TEXT NOT NULL,expires_at TEXT NOT NULL,updated_at TEXT NOT NULL
  )`).run();
}

async function readRows(db, sql, id) {
  try { const r = await db.prepare(sql).bind(id).all(); return r.results || []; }
  catch { return []; }
}

export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, `data-export:${user.id}`, 5, 3600);
  if (!rate.ok) return json({ error: "Limite de exportações atingido. Tente novamente mais tarde." }, 429);
  try {
    await ensureOptionalTables(env.DB);
    const [account, conversations, profile, memories, events, feedback, preferences, tasks, files, github, drive, evaluations] = await Promise.all([
      env.DB.prepare("SELECT id,email,name,created_at FROM users WHERE id=?").bind(user.id).first(),
      readRows(env.DB, "SELECT id,title,messages,created_at,updated_at FROM conversations WHERE user_id=? ORDER BY created_at", user.id),
      env.DB.prepare("SELECT display_name,gender_identity,treatment,occupation,education,interests,goals,about,onboarding_completed,updated_at FROM user_profiles WHERE user_id=?").bind(user.id).first().catch(()=>null),
      readRows(env.DB, "SELECT id,category,content,source_type,source_ref,confidence,status,created_at,updated_at,last_used_at FROM alfred_memories WHERE user_id=?", user.id),
      readRows(env.DB, "SELECT id,event_type,title,detail,metadata_json,source,created_at FROM alfred_events WHERE user_id=?", user.id),
      readRows(env.DB, "SELECT id,rating,model,context_label,correction,created_at FROM alfred_feedback WHERE user_id=?", user.id),
      env.DB.prepare("SELECT tone,detail_level,initiative,humor,updated_at FROM alfred_social_preferences WHERE user_id=?").bind(user.id).first().catch(()=>null),
      readRows(env.DB, "SELECT id,task_type,title,cadence,active,next_run_at,last_run_at,created_at,updated_at FROM alfred_tasks WHERE user_id=?", user.id),
      readRows(env.DB, "SELECT id,name,mime,size,created_at FROM user_files WHERE user_id=?", user.id),
      env.DB.prepare("SELECT repo_owner,repo_name,default_branch,updated_at FROM github_connections WHERE user_id=?").bind(user.id).first().catch(()=>null),
      env.DB.prepare("SELECT folder_id,expires_at,updated_at FROM drive_connections WHERE user_id=?").bind(user.id).first().catch(()=>null),
      readRows(env.DB, "SELECT id,suite_version,passed,failed,skipped,results_json,duration_ms,created_at FROM alfred_eval_runs WHERE user_id=?", user.id)
    ]);
    return json({
      exported_at: new Date().toISOString(),
      format: "Alfred personal data export v1",
      account, profile: profile || null, conversations, memories, events, feedback,
      preferences: preferences || null, tasks, files_metadata: files,
      integrations: { github, google_drive: drive },
      evaluations,
      notes: [
        "Tokens, senhas, hashes de sessão e segredos de integração não são incluídos.",
        "Arquivos binários da biblioteca não são incorporados; files_metadata contém seus metadados. Baixe-os individualmente antes de excluir a conta.",
        "Dados mantidos diretamente por provedores externos não fazem parte deste arquivo."
      ]
    }, 200, { "Content-Disposition": 'attachment; filename="alfred-meus-dados.json"' });
  } catch (error) {
    return json({ error: "Não foi possível exportar seus dados.", detail: error.message }, 500);
  }
}

export async function onRequestDelete({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "Origem não permitida." }, 403);
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Dados inválidos." }, 400); }
  const action = String(body.action || "");
  const allowed = new Set(["conversations", "memories", "activity", "feedback", "tasks"]);
  if (!allowed.has(action)) return json({ error: "Ação de exclusão inválida." }, 400);
  try {
    await ensureOptionalTables(env.DB);
    const queries = {
      conversations: "DELETE FROM conversations WHERE user_id=?",
      memories: "DELETE FROM alfred_memories WHERE user_id=?",
      activity: "DELETE FROM alfred_events WHERE user_id=?",
      feedback: "DELETE FROM alfred_feedback WHERE user_id=?",
      tasks: "DELETE FROM alfred_tasks WHERE user_id=?"
    };
    const result = await env.DB.prepare(queries[action]).bind(user.id).run();
    return json({ ok: true, deleted: Number(result.meta?.changes || 0), action });
  } catch (error) {
    return json({ error: "Não foi possível excluir os dados selecionados.", detail: error.message }, 500);
  }
}
