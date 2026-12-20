const TYPES = new Set(["weekly_review","integration_audit","knowledge_review","project_checkpoint","memory_maintenance"]);
const DAY = 86400000;
function next(cadence, now) { return new Date(now + (cadence === "daily" ? DAY : 7 * DAY)).toISOString(); }
function message(type,title) {
  const labels = {
    weekly_review: "Revisão periódica: reúna pendências e decisões recentes da sua conta. Nenhuma mensagem privada foi enviada para serviços externos.",
    integration_audit: "Auditoria agendada: verifique integrações conectadas, permissões e falhas recentes antes de qualquer alteração.",
    knowledge_review: "Revisão de conhecimento: identifique referências pendentes de verificação e informações que podem estar desatualizadas.",
    project_checkpoint: "Ponto de controle: revise tarefas e marcos do projeto, destacando itens atrasados sem executar alterações.",
    memory_maintenance: "Manutenção da memória: revise duplicatas e registros antigos manualmente; esta rotina não apaga memórias automaticamente."
  };
  return labels[type] || ("Lembrete agendado: " + title);
}
async function runScheduled(env, now = new Date()) {
  const iso = now.toISOString();
  const due = await env.DB.prepare("SELECT id,user_id,task_type,title,cadence FROM alfred_tasks WHERE active=1 AND next_run_at<=? ORDER BY next_run_at ASC LIMIT 50").bind(iso).all();
  let processed = 0, failed = 0;
  for (const task of due.results || []) {
    if (!TYPES.has(task.task_type)) continue;
    const eventId = crypto.randomUUID();
    const following = next(task.cadence,now.getTime());
    try {
      // Claim atomically so overlapping Cron invocations cannot duplicate an event.
      const claim = await env.DB.prepare("UPDATE alfred_tasks SET last_run_at=?,next_run_at=?,updated_at=? WHERE id=? AND user_id=? AND active=1 AND next_run_at<=?")
        .bind(iso,following,iso,task.id,task.user_id,iso).run();
      if (!Number(claim.meta?.changes || 0)) continue;
      try {
        await env.DB.prepare("INSERT INTO alfred_events(id,user_id,event_type,title,detail,source,created_at) VALUES(?,?,?,?,?,?,?)")
          .bind(eventId,task.user_id,"task","Alfred — " + task.title,message(task.task_type,task.title),"scheduled-worker",iso).run();
        processed++;
      } catch (error) {
        await env.DB.prepare("UPDATE alfred_tasks SET last_run_at=NULL,next_run_at=?,updated_at=? WHERE id=? AND user_id=? AND last_run_at=?")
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
