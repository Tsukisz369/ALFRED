function nextRun(cadence, current) {
  const delta = cadence === "daily" ? 86400000 : 7 * 86400000;
  return new Date(new Date(current).getTime() + delta).toISOString();
}

async function ensure(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS alfred_tasks (
    id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    task_type TEXT NOT NULL,title TEXT NOT NULL,cadence TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,next_run_at TEXT NOT NULL,last_run_at TEXT,
    created_at TEXT NOT NULL,updated_at TEXT NOT NULL
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS alfred_events (
    id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL,title TEXT NOT NULL,detail TEXT NOT NULL DEFAULT '',
    metadata_json TEXT,source TEXT NOT NULL DEFAULT 'alfred',created_at TEXT NOT NULL
  )`).run();
}

export default {
  async fetch() {
    return Response.json({ service: "alfred-automation", status: "online", schedule: "daily at 12:00 UTC" });
  },
  async scheduled(controller, env) {
    if (!env.DB) throw new Error("Binding D1 DB ausente.");
    await ensure(env.DB);
    const now = new Date().toISOString();
    const due = await env.DB.prepare("SELECT id,user_id,task_type,title,cadence FROM alfred_tasks WHERE active=1 AND next_run_at<=? ORDER BY next_run_at LIMIT 200").bind(now).all();
    for (const task of due.results || []) {
      const detail = task.task_type === "integration_audit"
        ? "Verificação operacional agendada. Abra Autoconhecimento e execute a bateria para testar as integrações conectadas."
        : task.task_type === "knowledge_review"
          ? "Revisar contribuições pendentes da memória coletiva e confirmar fontes e validade."
          : task.task_type === "project_checkpoint"
            ? "Revisar o estado dos projetos, decisões recentes, próximos passos e bloqueios."
            : task.task_type === "memory_maintenance"
              ? "Revisar memórias antigas, corrigir registros desatualizados e apagar o que não for mais necessário."
              : "Revisão periódica dos acontecimentos, objetivos e tarefas do Alfred.";
      await env.DB.prepare("INSERT INTO alfred_events (id,user_id,event_type,title,detail,source,created_at) VALUES (?,?,?,?,?,?,?)")
        .bind(crypto.randomUUID(), task.user_id, "task", task.title, detail, "automation", now).run();
      await env.DB.prepare("UPDATE alfred_tasks SET last_run_at=?,next_run_at=?,updated_at=? WHERE id=? AND user_id=?")
        .bind(now, nextRun(task.cadence, now), now, task.id, task.user_id).run();
    }
  }
};
