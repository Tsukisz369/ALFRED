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
export default {
  async scheduled(controller, env, ctx) { ctx.waitUntil(runScheduled(env)); },
  async fetch() { return new Response("Not found",{status:404,headers:{"Cache-Control":"no-store"}}); }
};
