const TYPES = new Set(["reminder","weekly_review","integration_audit","knowledge_review","project_checkpoint","memory_maintenance"]);
const DAY = 86400000;
function next(cadence, now) { return new Date(now + (cadence === "daily" ? DAY : 7 * DAY)).toISOString(); }
async function buildTaskDetail(env, task, now) {
  const iso = now.toISOString();
  const weekAgo = new Date(now.getTime() - 7 * DAY).toISOString();
  const fortnightAgo = new Date(now.getTime() - 14 * DAY).toISOString();
  if (task.task_type === "reminder") return "Lembrete agendado: " + task.title + ". O evento foi registrado na sua linha do tempo do Alfred.";
  if (task.task_type === "weekly_review") {
    const [events,tasks] = await Promise.all([
      env.DB.prepare("SELECT event_type,title,created_at FROM alfred_events WHERE user_id=? AND created_at>=? ORDER BY created_at DESC LIMIT 8").bind(task.user_id,weekAgo).all(),
      env.DB.prepare("SELECT COUNT(*) AS total FROM alfred_tasks WHERE user_id=? AND active=1").bind(task.user_id).first()
    ]);
    const recent=(events.results||[]).map(e=>e.title+" ("+e.event_type+")").join("; ");
    return "Resumo real dos últimos 7 dias: "+(events.results||[]).length+" eventos recentes e "+Number(tasks?.total||0)+" tarefas recorrentes ativas."+ (recent?" Eventos: "+recent: " Nenhum evento foi registrado no período.")+" Nenhum conteúdo de conversa foi consultado.";
  }
  if (task.task_type === "integration_audit") {
    const rows=await env.DB.prepare("SELECT event_type,title,created_at FROM alfred_events WHERE user_id=? AND created_at>=? AND event_type IN ('error','deployment','test') ORDER BY created_at DESC LIMIT 10").bind(task.user_id,fortnightAgo).all();
    const items=rows.results||[], errors=items.filter(x=>x.event_type==="error");
    return "Auditoria do registro operacional dos últimos 14 dias: "+errors.length+" eventos classificados como erro, "+items.filter(x=>x.event_type==="deployment").length+" implantações registradas e "+items.filter(x=>x.event_type==="test").length+" avaliações/testes registrados."+(items.length?" Registros recentes: "+items.map(x=>x.event_type+": "+x.title).join("; "):" Nenhum evento operacional desse tipo foi registrado.")+" Isso não comprova a saúde de integrações que não emitiram eventos.";
  }
  if (task.task_type === "knowledge_review") {
    const rows=await env.DB.prepare("SELECT question,source_title,status FROM knowledge_entries WHERE (owner_id=? OR owner_id IS NULL) AND status='pending' ORDER BY created_at DESC LIMIT 10").bind(task.user_id).all();
    const items=rows.results||[];
    return "Revisão da base de conhecimento: "+items.length+" referências pendentes visíveis nesta consulta."+(items.length?" Itens: "+items.map(x=>(x.source_title||"Sem título")+": "+x.question).join("; "):" Não foram encontrados itens pendentes.")+" Itens compartilhados podem ser revisados por outros responsáveis; nenhum status foi alterado.";
  }
  if (task.task_type === "project_checkpoint") {
    const rows=await env.DB.prepare("SELECT title,task_type,next_run_at FROM alfred_tasks WHERE user_id=? AND active=1 ORDER BY next_run_at ASC LIMIT 20").bind(task.user_id).all();
    const items=rows.results||[], overdue=items.filter(x=>x.next_run_at<=iso);
    return "Ponto de controle: "+items.length+" tarefas recorrentes ativas, das quais "+overdue.length+" estão vencidas neste momento."+(items.length?" Próximas/vencidas: "+items.slice(0,8).map(x=>x.title+" ("+x.task_type+", "+x.next_run_at+")").join("; "):" Nenhuma tarefa recorrente ativa.")+" Nenhuma tarefa foi desativada ou modificada por esta revisão.";
  }
  if (task.task_type === "memory_maintenance") {
    const row=await env.DB.prepare("SELECT COUNT(*) AS total FROM alfred_memories WHERE user_id=? AND status='active'").bind(task.user_id).first();
    const categories=await env.DB.prepare("SELECT category,COUNT(*) AS total FROM alfred_memories WHERE user_id=? AND status='active' GROUP BY category ORDER BY total DESC").bind(task.user_id).all();
    return "Inventário de memória: "+Number(row?.total||0)+" registros ativos."+(categories.results?.length?" Distribuição: "+categories.results.map(x=>x.category+"="+x.total).join(", "):" Nenhuma memória ativa.")+" Esta rotina apenas informa; não apaga, reescreve nem combina memórias.";
  }
  return "Tarefa agendada executada sem uma rotina de resumo específica.";
}
async function runScheduled(env, now = new Date()) {
  const iso = now.toISOString();
  const due = await env.DB.prepare("SELECT id,user_id,task_type,title,cadence FROM alfred_tasks WHERE active=1 AND next_run_at<=? ORDER BY next_run_at ASC LIMIT 50").bind(iso).all();
  let processed = 0, failed = 0;
  for (const task of due.results || []) {
    if (!TYPES.has(task.task_type)) continue;
    const eventId = crypto.randomUUID();
    const oneShot = task.cadence === "once";
    const following = oneShot ? iso : next(task.cadence,now.getTime());
    try {
      // Claim atomically so overlapping Cron invocations cannot duplicate an event.
      const claim = await env.DB.prepare("UPDATE alfred_tasks SET last_run_at=?,next_run_at=?,active=CASE WHEN ? THEN 0 ELSE active END,updated_at=? WHERE id=? AND user_id=? AND active=1 AND next_run_at<=?")
        .bind(iso,following,oneShot?1:0,iso,task.id,task.user_id,iso).run();
      if (!Number(claim.meta?.changes || 0)) continue;
      try {
        await env.DB.prepare("INSERT INTO alfred_events(id,user_id,event_type,title,detail,source,created_at) VALUES(?,?,?,?,?,?,?)")
          .bind(eventId,task.user_id,"task","Alfred — " + task.title,await buildTaskDetail(env,task,now),"scheduled-worker",iso).run();
        processed++;
      } catch (error) {
        await env.DB.prepare("UPDATE alfred_tasks SET last_run_at=NULL,next_run_at=?,active=1,updated_at=? WHERE id=? AND user_id=? AND last_run_at=?")
          .bind(iso,iso,task.id,task.user_id,iso).run().catch(()=>{});
        throw error;
      }
    } catch (error) { failed++; console.error("scheduled task failed",task.id,String(error?.message||error)); }
  }
  return { processed, failed, scanned: (due.results || []).length, at: iso };
}

async function ensureBriefingTable(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS proactive_briefings (id TEXT PRIMARY KEY,user_id TEXT NOT NULL,briefing_json TEXT NOT NULL,generated_at TEXT NOT NULL)").run();
  await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_proactive_briefings_user_latest ON proactive_briefings(user_id,generated_at DESC)").run();
}

async function safeQuery(promise, fallback) {
  try { return await promise; } catch { return fallback; }
}

async function collectPullRequests(env) {
  if (!env.GITHUB_TOKEN) return { skipped: true, reason: "token_missing", open: [], checks: [] };
  const headers = { Authorization: "Bearer " + env.GITHUB_TOKEN, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "ALFRED-Proactive" };
  try {
    const [pullResponse, runsResponse] = await Promise.all([
      fetch("https://api.github.com/repos/Tsukisz369/ALFRED/pulls?state=open&per_page=8", { headers, signal: AbortSignal.timeout(2500) }),
      fetch("https://api.github.com/repos/Tsukisz369/ALFRED/actions/runs?per_page=5", { headers, signal: AbortSignal.timeout(2500) }),
    ]);
    const prs = pullResponse.ok ? await pullResponse.json() : [];
    const runs = runsResponse.ok ? await runsResponse.json() : { workflow_runs: [] };
    const open = (Array.isArray(prs) ? prs : []).map(pr => ({ number: pr.number, title: String(pr.title || "").slice(0, 180), url: pr.html_url, updatedAt: pr.updated_at, head: pr.head?.ref, base: pr.base?.ref }));
    const checks = (Array.isArray(runs?.workflow_runs) ? runs.workflow_runs : []).map(run => ({ name: String(run.name || run.path || "workflow").slice(0, 120), status: run.status, conclusion: run.conclusion || null, updatedAt: run.updated_at, url: run.html_url, branch: run.head_branch }));
    return { skipped: !pullResponse.ok && !runsResponse.ok, reason: !pullResponse.ok && !runsResponse.ok ? "github_unavailable" : null, open, checks };
  } catch { return { skipped: true, reason: "github_timeout", open: [], checks: [] }; }
}
async function collectWeather(env) {
  const lat = Number(env.BRIEFING_LATITUDE), lon = Number(env.BRIEFING_LONGITUDE);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  try {
    const url = "https://api.open-meteo.com/v1/forecast?latitude=" + lat + "&longitude=" + lon + "&current=temperature_2m,precipitation,weather_code&timezone=auto";
    const response = await fetch(url, { signal: AbortSignal.timeout(2000) });
    if (!response.ok) return null;
    const data = await response.json();
    return data.current ? { temperatureC: data.current.temperature_2m, precipitationMm: data.current.precipitation, weatherCode: data.current.weather_code, observedAt: data.current.time } : null;
  } catch { return null; }
}

export function buildBriefing({ pendingTasks = [], pullRequests = { skipped: true, open: [] }, weather = null, generatedAt = new Date().toISOString() } = {}) {
  return {
    schemaVersion: 1,
    generatedAt,
    summary: { pendingTasks: pendingTasks.length, openPullRequests: pullRequests.open?.length || 0 },
    pendingTasks: pendingTasks.slice(0, 20).map(task => ({ id: task.id, title: String(task.title || "Tarefa pendente").slice(0, 180), type: task.task_type || "task", dueAt: task.next_run_at || null })),
    repository: { name: "Tsukisz369/ALFRED", pullRequests: pullRequests.open || [], recentChecks: pullRequests.checks || [], skipped: Boolean(pullRequests.skipped), reason: pullRequests.reason || null },
    weather,
  };
}

async function runMorningBriefing(env, now = new Date()) {
  const generatedAt = now.toISOString();
  await ensureBriefingTable(env);
  const usersResult = await safeQuery(env.DB.prepare("SELECT id FROM users ORDER BY id LIMIT 500").all(), { results: [] });
  const [pullRequests, weather] = await Promise.all([collectPullRequests(env), collectWeather(env)]);
  let saved = 0;
  for (const row of usersResult.results || []) {
    const tasksResult = await safeQuery(env.DB.prepare("SELECT id,title,task_type,next_run_at FROM alfred_tasks WHERE user_id=? AND active=1 ORDER BY next_run_at ASC LIMIT 20").bind(row.id).all(), { results: [] });
    const briefing = buildBriefing({ pendingTasks: tasksResult.results || [], pullRequests, weather, generatedAt });
    const id = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO proactive_briefings(id,user_id,briefing_json,generated_at) VALUES(?,?,?,?)")
      .bind(id, row.id, JSON.stringify(briefing), generatedAt).run();
    saved++;
    if (env.BRIEFING_WEBHOOK_URL && env.BRIEFING_WEBHOOK_SECRET) {
      try {
        const payload = JSON.stringify({ userId: row.id, briefing });
        const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.BRIEFING_WEBHOOK_SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
        const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload)));
        const digest = [...signature].map(byte => byte.toString(16).padStart(2, "0")).join("");
        await fetch(env.BRIEFING_WEBHOOK_URL, { method: "POST", headers: { "Content-Type": "application/json", "X-Alfred-Signature": "sha256=" + digest }, body: payload, signal: AbortSignal.timeout(2000) });
      } catch { /* optional signed delivery never blocks persistence */ }
    }
  }
  return { saved, generatedAt };
}

export default {
  async scheduled(controller, env, ctx) {\n    ctx.waitUntil(runScheduled(env));\n    if (controller.cron === "0 9 * * *") ctx.waitUntil(runMorningBriefing(env));\n  },
  async fetch() { return new Response("Not found",{status:404,headers:{"Cache-Control":"no-store"}}); }
};
