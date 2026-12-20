import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { classifyBuiltInIntent, classifyCognitiveProfile, extractMissingSlots, normalizeText, scoreBandit, tokenize } from "../functions/_cognitive-engine.js";
const source=path=>readFile(new URL("../"+path,import.meta.url),"utf8");

test("rule engine classifies Portuguese commands without a model",()=>{
  assert.equal(classifyBuiltInIntent("Bom dia, Alfred")?.intent,"greeting");
  assert.equal(classifyBuiltInIntent("Por favor, pare o compartilhamento da tela")?.intent,"stop_screen");
  assert.equal(classifyBuiltInIntent("Me lembre de estudar amanhã")?.intent,"create_reminder");
  assert.equal(classifyBuiltInIntent("pergunta totalmente fora das regras"),null);
});
test("TF-IDF normalization and tokenization are deterministic and Portuguese-aware",()=>{
  assert.equal(normalizeText("Ação, amanhã!"),"acao amanha");
  assert.deepEqual(tokenize("quero criar um lembrete para amanhã"),["quero","criar","lembrete","amanha"]);
});
test("entity slot extraction asks only for required missing values",()=>{
  const entities={dates:["amanhã"],times:["19:30"],urls:[],files:[],repositories:[],values:[]};
  const result=extractMissingSlots(["date","time","repository"],entities,{repository:"Tsukisz369/ALFRED"});
  assert.deepEqual(result.slots,{repository:"Tsukisz369/ALFRED",date:"amanhã",time:"19:30"});
  assert.deepEqual(result.missing,[]);
});
test("cognitive profiles are transparent strategies, not consciousness claims",()=>{
  assert.equal(classifyCognitiveProfile("oi","auto").profile,"restricted");
  assert.equal(classifyCognitiveProfile("explique com profundidade a epistemologia da História","reasoning").profile,"reasoning");
  assert.match(classifyCognitiveProfile("qualquer texto","experimental").description,/não representa consciência/ii);
  assert.equal(classifyCognitiveProfile("qualquer texto","agi").profile,"experimental");
  assert.match(classifyCognitiveProfile("qualquer texto","divine").label,/metáfora/);
});
test("UCB1 bandit ranks observed success with exploration",()=>{
  const ranked=scoreBandit([{model_id:"A",samples:20,successes:18},{model_id:"B",samples:2,successes:2}]);
  assert.equal(ranked.length,2);
  assert.ok(ranked.every(x=>Number.isFinite(x.ucb)));
  assert.ok(ranked.some(x=>x.model_id==="B"));
});
test("Self-update endpoints authenticate and never return server credentials",async()=>{
  const api=await source("functions/api/self-update.js");
  assert.match(api,/getUser\(request,env\)/);
  assert.match(api,/sameOrigin\(request\)/);
  assert.match(api,/CLOUDFLARE_API_TOKEN/);
  assert.match(api,/GITHUB_TOKEN/);
  assert.match(api,/confirmed!==true/);
  assert.match(api,/check-runs/);
  assert.match(api,/deployments\/.*rollback/);
  assert.doesNotMatch(api,/return json\(\{[^}]*:\s*env\.(?:GITHUB_TOKEN|CLOUDFLARE_API_TOKEN)/);
});
test("Cognitive API isolates training by authenticated account",async()=>{
  const api=await source("functions/api/cognitive.js");
  assert.match(api,/getUser\(request,env\)/);
  assert.match(api,/WHERE user_id=\?/);
  assert.match(api,/INSERT OR IGNORE INTO alfred_intent_examples/);
  assert.match(api,/alfred_dialogue_states/);
});
test("Self-update migration is additive and idempotent",async()=>{
  const sql=await source("migrations/0009_self_update_and_cognitive_engine.sql");
  for(const table of ["alfred_self_updates","alfred_intents","alfred_intent_examples","alfred_dialogue_states"])assert.match(sql,new RegExp("CREATE TABLE IF NOT EXISTS "+table));
  assert.match(sql,/REFERENCES users\(id\) ON DELETE CASCADE/);
  assert.doesNotMatch(sql,/CREATE TABLE IF NOT EXISTS alfred_memories/);
});
test("Developer panel contains live self-update and NLU training controls",async()=>{
  const html=await source("public/configuracoes/desenvolvedor.html");
  for(const id of ["self-update-health","self-update-refresh","self-update-rollback","intent-training-form","cognitive-metrics"])assert.match(html,new RegExp('id="'+id+'"'));
  assert.match(html,/api\/self-update/);
  assert.match(html,/api\/cognitive/);
});
test("Chat offers honest cognitive profiles and rule-only execution",async()=>{
  const html=await source("public/index.html"),chat=await source("functions/api/chat.js");
  assert.match(html,/id="alfred-cognitive-profile"/);
  assert.match(html,/cognitiveProfile: perfilCognitivo/);
  assert.match(chat,/alfred-nlu-tfidf-v1/);
  assert.match(chat,/classifyIntent/);
  assert.match(chat,/não revele raciocínio interno privado/);
});

test("Task API reuses alfred_tasks with authenticated one-shot reminders",async()=>{
  const api=await source("functions/api/tasks.js");
  const worker=await source("workers/proactive/src/index.js");
  const wrangler=await source("workers/proactive/wrangler.toml");
  assert.match(api,/getUser\(request,env\)/);
  assert.match(api,/INSERT INTO alfred_tasks/);
  assert.match(api,/cadence=once/);
  assert.match(worker,/task_type === "reminder"/);
  assert.match(worker,/active=CASE WHEN \? THEN 0 ELSE active END/);
  assert.match(wrangler,/crons = \["\* \* \* \* \*"]/);
});

test("Adaptive model routing uses bounded UCB exploration and smoothed feedback",async()=>{
  const learning=await source("functions/_learning.js");
  assert.match(learning,/explorationBonus/);
  assert.match(learning,/Math\.sqrt\(2 \* Math\.log\(totalHealthSamples \+ 1\) \/ samples\)/);
  assert.match(learning,/personalObservations >= 5/);
});
test("Voice commands reuse the NLU and existing task scheduler",async()=>{
  const html=await source("public/index.html");
  assert.match(html,/executarComandoVozRapido/);
  assert.match(html,/__alfredPendingReminderDate/);
  assert.match(html,/fetch\("\/api\/tasks"/);
  assert.match(html,/intent==="start_screen"/);
  assert.match(html,/intent==="stop_screen"/);
});
test("Clippy hints are opt-in, local and removable",async()=>{
  const clippy=await source("public/clippy.js");
  const developer=await source("public/configuracoes/desenvolvedor.html");
  assert.match(clippy,/alfred-clippy-enabled/);
  assert.doesNotMatch(clippy,/fetch\(/);
  assert.match(developer,/clippy-enabled/);
});
