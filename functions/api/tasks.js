import { json, sameOrigin, getUser, rateLimit } from "../_auth.js";
const TYPES=new Set(["reminder","weekly_review","integration_audit","knowledge_review","project_checkpoint","memory_maintenance"]);
const clean=(v,n=180)=>String(v??"").trim().slice(0,n);
export async function onRequestGet({request,env}) {
  const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
  const limit=await rateLimit(request,env,"tasks-read:"+user.id,60,60);if(!limit.ok)return json({error:"Muitas consultas a tarefas."},429);
  const rows=await env.DB.prepare("SELECT id,task_type,title,cadence,active,next_run_at,last_run_at,created_at,updated_at FROM alfred_tasks WHERE user_id=? ORDER BY next_run_at ASC LIMIT 100").bind(user.id).all();
  return json({tasks:rows.results||[]});
}
export async function onRequestPost({request,env}) {
  if(!sameOrigin(request))return json({error:"Origem não permitida."},403);
  const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
  const limit=await rateLimit(request,env,"tasks-write:"+user.id,20,3600);if(!limit.ok)return json({error:"Limite de criação de tarefas atingido."},429);
  let body;try{body=await request.json();}catch{return json({error:"JSON inválido."},400);}
  const id=clean(body.id,80),action=clean(body.action,20);
  if(action==="delete"){
    if(!id)return json({error:"ID obrigatório."},400);
    await env.DB.prepare("DELETE FROM alfred_tasks WHERE id=? AND user_id=?").bind(id,user.id).run();
    return json({ok:true});
  }
  if(action==="toggle"){
    if(!id||typeof body.active!=="boolean")return json({error:"ID e estado são obrigatórios."},400);
    await env.DB.prepare("UPDATE alfred_tasks SET active=?,updated_at=? WHERE id=? AND user_id=?").bind(body.active?1:0,new Date().toISOString(),id,user.id).run();
    return json({ok:true});
  }
  const taskType=clean(body.task_type,40),title=clean(body.title,180),cadence=clean(body.cadence,20);
  if(!TYPES.has(taskType)||!title)return json({error:"Tipo ou título de tarefa inválido."},400);
  if(taskType==="reminder"&&cadence!=="once")return json({error:"Lembretes pontuais devem usar cadence=once."},400);
  if(taskType!=="reminder"&&!["daily","weekly"].includes(cadence))return json({error:"Rotinas recorrentes aceitam cadence daily ou weekly."},400);
  const when=new Date(body.next_run_at);
  if(!Number.isFinite(when.getTime())||when.getTime()<Date.now()-60000||when.getTime()>Date.now()+366*86400000)return json({error:"Informe uma data futura válida, dentro de 12 meses."},400);
  const now=new Date().toISOString(),taskId=crypto.randomUUID();
  await env.DB.prepare("INSERT INTO alfred_tasks(id,user_id,task_type,title,cadence,active,next_run_at,created_at,updated_at) VALUES(?,?,?,?,?,1,?,?,?)").bind(taskId,user.id,taskType,title,cadence,when.toISOString(),now,now).run();
  return json({ok:true,task:{id:taskId,task_type:taskType,title,cadence,active:1,next_run_at:when.toISOString()}},201);
}
