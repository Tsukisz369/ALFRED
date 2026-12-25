import test from "node:test";
import assert from "node:assert/strict";
import {
  validateTaskPlan, getReadySteps, refreshTaskState, buildCoordinatorInstructions,
  READ_ONLY_TOOLS, APPROVAL_TOOLS, storedTaskCheckpoint
} from "../functions/_agent-orchestrator.js";

const valid = () => ({goal:"Pesquisar e comparar documentação",steps:[
  {id:"search",title:"Pesquisar",tool:"web_search",args:{query:"Cloudflare Workflows"}},
  {id:"review",title:"Analisar",tool:"library_catalog_search",args:{query:"agentes"},dependsOn:["search"]}
]});

test("valida plano e preserva dependências",()=>{
  const plan=validateTaskPlan(valid());
  assert.equal(plan.steps.length,2);
  assert.deepEqual(getReadySteps(plan).map(x=>x.id),["search"]);
});
test("rejeita ferramenta arbitrária e comandos executáveis",()=>{
  for (const tool of ["shell_exec","powershell","fetch_url","unknown"]) {
    const input=valid(); input.steps[0].tool=tool;
    assert.throws(()=>validateTaskPlan(input),/Ferramenta não permitida/);
  }
});
test("marca ferramentas com efeitos externos para aprovação",()=>{
  const plan=validateTaskPlan({goal:"Criar rascunho",steps:[{id:"draft",tool:"gmail_create_draft",args:{to:"a@b.test",subject:"x",text:"y"}}]});
  assert.equal(plan.steps[0].requiresApproval,true);
  assert.ok(APPROVAL_TOOLS.has("gmail_create_draft"));
  assert.ok(READ_ONLY_TOOLS.has("gmail_search"));
});
test("rejeita dependência inexistente",()=>{
  const input=valid(); input.steps[1].dependsOn=["missing"];
  assert.throws(()=>validateTaskPlan(input),/Dependência inexistente/);
});
test("rejeita ciclos",()=>{
  const input=valid(); input.steps[0].dependsOn=["review"];
  assert.throws(()=>validateTaskPlan(input),/circular/);
});
test("limita número de etapas e tamanho do objetivo",()=>{
  assert.throws(()=>validateTaskPlan({goal:"x",steps:Array.from({length:13},(_,i)=>({id:"s"+i,tool:"web_search",args:{query:"abc"}}))}),/1 a 12/);
  assert.throws(()=>validateTaskPlan({goal:"x".repeat(4001),steps:[{id:"s",tool:"web_search",args:{query:"abc"}}]}),/4.000/);
});
test("recalcula estado sem declarar sucesso prematuro",()=>{
  const plan=validateTaskPlan(valid());
  assert.equal(refreshTaskState(plan),"queued");
  plan.steps[0].status="succeeded";
  assert.equal(refreshTaskState(plan),"needs_reconciliation");
  assert.equal(getReadySteps(plan)[0].id,"review");
  plan.steps[0].evidence={toolCallId:"call-1"};
  plan.steps[1].status="succeeded";
  plan.steps[1].evidence={d1Log:true};
  assert.equal(refreshTaskState(plan),"completed");
});
test("instruções do coordenador exigem evidência e aprovação",()=>{
  const prompt=buildCoordinatorInstructions();
  assert.match(prompt,/evidence/i);
  assert.match(prompt,/approval/i);
  assert.match(prompt,/needs_reconciliation/);
});

test("preserves exact stored checkpoint before an approval transition",()=>{
 const persisted='{"version":1,"steps":[{"id":"draft","status":"waiting_approval"}]}';
 const row={plan_json:persisted};
 const inMemory=JSON.parse(row.plan_json);
 inMemory.steps[0].status="pending";
 assert.equal(storedTaskCheckpoint(row),persisted);
 assert.notEqual(JSON.stringify(inMemory),storedTaskCheckpoint(row));
});
