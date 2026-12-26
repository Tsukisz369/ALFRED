import { json, sameOrigin, getUser, rateLimit } from "../_auth.js";
import { executarFerramentaAlfred } from "./assistant-tools.js";
import { assessToolRisk } from "../_governance.js";
import { validateTaskPlan, getReadySteps, refreshTaskState, summarizeTask, READ_ONLY_TOOLS, APPROVAL_TOOLS } from "../_agent-orchestrator.js";

const AGENT_TASKS_SQL = `CREATE TABLE IF NOT EXISTS alfred_agent_tasks (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL, goal TEXT NOT NULL, status TEXT NOT NULL,
 plan_json TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
)`;
async function ensureAgentTasks(db){if(!db)throw new Error("D1 indisponível.");await db.prepare(AGENT_TASKS_SQL).run();}
function decodeAgentTask(row){
 if(!row)return null;let plan;try{plan=JSON.parse(row.plan_json);}catch{throw new Error("Checkpoint corrompido; execução interrompida.");}
 const task={id:row.id,userId:row.user_id,goal:row.goal,status:row.status,steps:plan.steps,version:plan.version||1,createdAt:row.created_at,updatedAt:row.updated_at};
 if(task.status==="completed")task.status=refreshTaskState(task);
 return task;
}
function exposeAgentTask(task){
 return {...summarizeTask(task),steps:task.steps.map(({id,title,description,tool,dependsOn,requiresApproval,status,attempts,error,errorCode,result,evidence,approvedAt,startedAt,completedAt})=>({id,title,description,tool,dependsOn,requiresApproval,status,attempts,error,errorCode,result,evidence,approvedAt,startedAt,completedAt}))};
}
async function loadAgentTask(db,id,userId){
 const row=await db.prepare("SELECT * FROM alfred_agent_tasks WHERE id=? AND user_id=?").bind(id,userId).first();return decodeAgentTask(row);
}
async function saveAgentTask(db,task,expectedPlanJson=null){
 const now=new Date().toISOString();task.updatedAt=now;
 const nextPlan=JSON.stringify({version:task.version,steps:task.steps});
 const statement=expectedPlanJson===null
  ? db.prepare("UPDATE alfred_agent_tasks SET status=?,plan_json=?,updated_at=? WHERE id=? AND user_id=?").bind(task.status,nextPlan,now,task.id,task.userId)
  : db.prepare("UPDATE alfred_agent_tasks SET status=?,plan_json=?,updated_at=? WHERE id=? AND user_id=? AND plan_json=?").bind(task.status,nextPlan,now,task.id,task.userId,expectedPlanJson);
 const result=await statement.run();
 if(expectedPlanJson!==null&&result.meta?.changes===0)throw new Error("Conflito de concorrência: outra solicitação alterou esta etapa. Recarregue a tarefa.");
}
async function handleAgentTaskGet(request,env,user){
 await ensureAgentTasks(env.DB);const id=new URL(request.url).searchParams.get("agent_id");
 if(id){const task=await loadAgentTask(env.DB,id,user.id);return task?json({task:exposeAgentTask(task)}):json({error:"Tarefa não encontrada."},404);}
 const rows=await env.DB.prepare("SELECT * FROM alfred_agent_tasks WHERE user_id=? ORDER BY updated_at DESC LIMIT 30").bind(user.id).all();
 return json({agentTasks:(rows.results||[]).map(row=>exposeAgentTask(decodeAgentTask(row)))});
}
async function handleAgentTaskPost(body,request,env,user){
 await ensureAgentTasks(env.DB);const action=String(body.action||"");
 if(action==="agent_create"){
  let plan;try{plan=validateTaskPlan(body);}catch(error){return json({error:error.message},400);}
  const id=crypto.randomUUID(),now=new Date().toISOString(),task={id,userId:user.id,goal:plan.goal,status:"queued",steps:plan.steps,version:plan.version,createdAt:now,updatedAt:now};
  await env.DB.prepare("INSERT INTO alfred_agent_tasks(id,user_id,goal,status,plan_json,created_at,updated_at) VALUES(?,?,?,?,?,?,?)")
   .bind(id,user.id,plan.goal,task.status,JSON.stringify({version:plan.version,steps:plan.steps}),now,now).run();
  return json({task:exposeAgentTask(task)},201);
 }
 const id=String(body.taskId||"").trim();if(!id||id.length>80)return json({error:"taskId inválido."},400);
 const task=await loadAgentTask(env.DB,id,user.id);if(!task)return json({error:"Tarefa não encontrada."},404);
 if(["completed","cancelled"].includes(task.status))return json({task:exposeAgentTask(task)});
 if(action==="agent_cancel"){task.status="cancelled";for(const s of task.steps)if(s.status==="pending")s.status="blocked";await saveAgentTask(env.DB,task);return json({task:exposeAgentTask(task)});}
 if(action==="agent_approve"){
  if(body.confirmed!==true)return json({error:"Confirmação explícita obrigatória."},400);
  const step=task.steps.find(s=>s.id===String(body.stepId||""));
  if(!step||!step.requiresApproval||step.status!=="waiting_approval")return json({error:"Etapa não aguarda aprovação."},409);
  step.approvedAt=new Date().toISOString();step.status="pending";task.status="queued";await saveAgentTask(env.DB,task);return json({task:exposeAgentTask(task)});
 }
 if(action!=="agent_run")return json({error:"Ação de agente desconhecida."},400);
 const stranded=task.steps.find(s=>s.status==="running");
 if(stranded){
  const age=Date.now()-Date.parse(stranded.startedAt||0);
  if(Number.isFinite(age)&&age>=0&&age<180000)return json({task:exposeAgentTask(task),error:"Etapa ainda está em execução; aguarde antes de solicitar retomada."},409);
  stranded.status="needs_reconciliation";stranded.error="Execução interrompida ou sem confirmação após iniciar; reconcilie o estado externo antes de repetir.";task.status="needs_reconciliation";await saveAgentTask(env.DB,task);return json({task:exposeAgentTask(task),error:"Repetição bloqueada para evitar duplicidade."},409);
 }
 const ready=getReadySteps(task);
 if(!ready.length){task.status=refreshTaskState(task);await saveAgentTask(env.DB,task);return json({task:exposeAgentTask(task)});}
 const step=ready[0];
 if(step.requiresApproval&&!step.approvedAt){step.status="waiting_approval";task.status="waiting_approval";await saveAgentTask(env.DB,task);return json({task:exposeAgentTask(task),approvalRequired:{stepId:step.id,tool:step.tool,title:step.title}},202);}
 if(!READ_ONLY_TOOLS.has(step.tool)&&!APPROVAL_TOOLS.has(step.tool))return json({error:"Ferramenta não autorizada."},403);
 if(step.requiresApproval&&!assessToolRisk(step.tool,{...step.args,confirmed:true}).authorized)return json({error:"Governança recusou a operação."},403);
 const expectedPlan=JSON.stringify({version:task.version,steps:task.steps});
 step.status="running";step.startedAt=new Date().toISOString();step.attempts+=1;task.status="running";await saveAgentTask(env.DB,task,expectedPlan);
 const runningCheckpoint=JSON.stringify({version:task.version,steps:task.steps});
 try{
  const result=await executarFerramentaAlfred(step.tool,{...step.args,...(step.requiresApproval?{confirmed:true}:{})},{request,env,user});
  const serialized=JSON.stringify(result??null);step.result=serialized.length>16000?{truncated:true,excerpt:serialized.slice(0,16000)}:result;
  if(result?.status==="awaiting_state_token"&&result.stateToken){
   step.args={...step.args,stateToken:result.stateToken};step.status="pending";step.evidence=null;step.error=null;step.errorCode=null;
  }else if(result&&typeof result==="object"&&result.error){
   step.status=step.requiresApproval?"needs_reconciliation":"failed";
   step.error=String(result.error).slice(0,700);step.errorCode=String(result.code||"").slice(0,80);
  }else{
   step.evidence={toolCallId:crypto.randomUUID(),recordedAt:new Date().toISOString(),d1Log:true};
   step.status="succeeded";step.completedAt=new Date().toISOString();step.error=null;step.errorCode=null;
  }
 }catch(error){step.error=String(error?.message||error).slice(0,700);step.errorCode=String(error?.code||"").slice(0,80);if(error?.code==="stale_state"){step.status="pending";step.approvedAt=null;step.evidence=null;if(step.args&&typeof step.args==="object"){step.args={...step.args};delete step.args.stateToken;}}else step.status=step.requiresApproval?"needs_reconciliation":"failed";}
 task.status=refreshTaskState(task);await saveAgentTask(env.DB,task,runningCheckpoint);
 return json({task:exposeAgentTask(task),executedStep:step.id,stepSucceeded:step.status==="succeeded"});
}
const TYPES=new Set(["reminder","weekly_review","integration_audit","knowledge_review","project_checkpoint","memory_maintenance"]);
const clean=(v,n=180)=>String(v??"").trim().slice(0,n);
export async function onRequestGet({request,env}) {
  const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
  const limit=await rateLimit(request,env,"tasks-read:"+user.id,60,60);if (!limit.ok) return json({error:"Muitas consultas a tarefas."}, 429, limit.headers);
  if(new URL(request.url).searchParams.get("agent")==="1")return handleAgentTaskGet(request,env,user);
  const rows=await env.DB.prepare("SELECT id,task_type,title,cadence,active,next_run_at,last_run_at,created_at,updated_at FROM alfred_tasks WHERE user_id=? ORDER BY next_run_at ASC LIMIT 100").bind(user.id).all();
  return json({tasks:rows.results||[]});
}
export async function onRequestPost({request,env}) {
  if(!sameOrigin(request))return json({error:"Origem não permitida."},403);
  const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
  const limit=await rateLimit(request,env,"tasks-write:"+user.id,20,3600);if (!limit.ok) return json({error:"Limite de criação de tarefas atingido."}, 429, limit.headers);
  let body;try{body=await request.json();}catch{return json({error:"JSON inválido."},400);}
  const action=clean(body.action,40);
  if(action.startsWith("agent_")){
    const agentLimit=await rateLimit(request,env,"agent-task:"+user.id,20,60);
    if (!agentLimit.ok) return json({error:"Limite de operações de agente atingido."}, 429, agentLimit.headers);
    return handleAgentTaskPost(body,request,env,user);
  }
  const id=clean(body.id,80);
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
