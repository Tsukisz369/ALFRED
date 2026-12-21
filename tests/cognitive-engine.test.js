import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { classifyBuiltInIntent,classifyCognitiveProfile,extractMissingSlots,normalizeText,scoreBandit,tokenize } from "../functions/_cognitive-engine.js";
const source=path=>readFile(new URL("../"+path,import.meta.url),"utf8");
test("motor de regras classifica comandos em português sem modelo",()=>{
 assert.equal(classifyBuiltInIntent("Bom dia, Alfred")?.intent,"greeting");
 assert.equal(classifyBuiltInIntent("Por favor, pare o compartilhamento da tela")?.intent,"stop_screen");
 assert.equal(classifyBuiltInIntent("Me lembre de estudar amanhã")?.intent,"create_reminder");
 assert.equal(classifyBuiltInIntent("pergunta totalmente fora das regras"),null);
});
test("normalização TF-IDF e tokenização são determinísticas e adequadas ao português",()=>{
 assert.equal(normalizeText("Ação, amanhã!"),"acao amanha");
 assert.deepEqual(tokenize("quero criar um lembrete para amanhã"),["quero","criar","lembrete","amanha"]);
});
test("extração de entidades solicita somente os campos obrigatórios ausentes",()=>{
 const entities={dates:["amanhã"],times:["19:30"],urls:[],files:[],repositories:[],values:[]};
 const result=extractMissingSlots(["date","time","repository"],entities,{repository:"Tsukisz369/ALFRED"});
 assert.deepEqual(result.slots,{repository:"Tsukisz369/ALFRED",date:"amanhã",time:"19:30"});assert.deepEqual(result.missing,[]);
});
test("perfis cognitivos são estratégias transparentes, não alegações de consciência",()=>{
 assert.equal(classifyCognitiveProfile("oi","auto").profile,"contextual");
 assert.equal(classifyCognitiveProfile("oi","restricted").profile,"contextual");
 assert.equal(classifyCognitiveProfile("oi","restricted",{allowStrictNlu:true}).profile,"restricted");
 assert.equal(classifyCognitiveProfile("explique com profundidade a epistemologia da História","reasoning").profile,"reasoning");
 assert.match(classifyCognitiveProfile("qualquer texto","experimental").description,/não representa consciência/i);
 assert.equal(classifyCognitiveProfile("qualquer texto","agi").profile,"experimental");
 assert.match(classifyCognitiveProfile("qualquer texto","divine").label,/metáfora/);
});
test("bandit UCB1 classifica sucesso observado com exploração",()=>{
 const ranked=scoreBandit([{model_id:"A",samples:20,successes:18},{model_id:"B",samples:2,successes:2}]);
 assert.equal(ranked.length,2);assert.ok(ranked.every(x=>Number.isFinite(x.ucb)));assert.ok(ranked.some(x=>x.model_id==="B"));
});
test("API cognitiva mantém apenas classificação autenticada usada pelo chat",async()=>{
 const api=await source("functions/api/cognitive.js");
 assert.match(api,/getUser\(request,env\)/);assert.match(api,/sameOrigin\(request\)/);assert.match(api,/action,30\)!=="classify"/);assert.match(api,/classifyIntent/);
 assert.doesNotMatch(api,/alfred_self_updates|INSERT OR IGNORE INTO alfred_intent_examples|alfred_dialogue_states/);
});
test("migração de limpeza remove apenas tabelas descontinuadas",async()=>{
 const sql=await source("migrations/0010_remove_retired_workspace_tables.sql");
 assert.match(sql,/DROP TABLE IF EXISTS alfred_codex_sessions/);assert.match(sql,/DROP TABLE IF EXISTS alfred_self_updates/);
 assert.doesNotMatch(sql,/DROP TABLE IF EXISTS alfred_intents/);
});
test("chat preserva perfis cognitivos e NLU determinística",async()=>{
 const html=await source("public/index.html"),chat=await source("functions/api/chat.js");
 assert.match(html,/id="alfred-cognitive-profile"/);assert.match(html,/cognitiveProfile: perfilCognitivo/);
 assert.match(chat,/alfred-nlu-tfidf-v1/);assert.match(chat,/classifyIntent/);assert.match(chat,/não revele raciocínio interno privado/);
});
test("API de tarefas mantém lembretes autenticados",async()=>{
 const api=await source("functions/api/tasks.js"),worker=await source("workers/proactive/src/index.js"),wrangler=await source("workers/proactive/wrangler.toml");
 assert.match(api,/getUser\(request,env\)/);assert.match(api,/INSERT INTO alfred_tasks/);assert.match(api,/cadence=once/);
 assert.match(worker,/task_type === "reminder"/);assert.match(worker,/active=CASE WHEN \? THEN 0 ELSE active END/);assert.match(wrangler,/crons = \["\* \* \* \* \*"]/);
});
test("roteamento adaptativo usa exploração UCB limitada e feedback suavizado",async()=>{
 const learning=await source("functions/_learning.js");assert.match(learning,/explorationBonus/);assert.match(learning,/personalObservations >= 5/);
});
test("comandos de voz reutilizam NLU e agendador de tarefas",async()=>{
 const html=await source("public/index.html");assert.match(html,/executarComandoVozRapido/);assert.match(html,/__alfredPendingReminderDate/);
 assert.match(html,/fetch\("\/api\/tasks"/);assert.match(html,/intent==="start_screen"/);assert.match(html,/intent==="stop_screen"/);
});
