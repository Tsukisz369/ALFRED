import test from "node:test";
import assert from "node:assert/strict";
import { onRequestPost } from "../functions/api/tasks.js";

function mockDb(){
 const inserts=[];
 return {inserts,prepare(sql){
  let args=[];
  return {bind(...values){args=values;return this;},
   async first(){if(sql.includes("FROM sessions JOIN users"))return {id:"user-test",email:"test@example.invalid",name:"Tester"};if(sql.includes("FROM alfred_agent_tasks"))return null;return null;},
   async run(){if(sql.includes("INSERT INTO alfred_agent_tasks"))inserts.push(args);return {meta:{changes:1}};},
   async all(){return {results:[]};}
  };
 }};
}
function makeContext(body,requestOrigin="https://alfred.example",originHeader=requestOrigin){
 const DB=mockDb();
 const request=new Request(requestOrigin+"/api/tasks",{method:"POST",headers:{Origin:originHeader,Cookie:"alfred_session="+"a".repeat(64),"Content-Type":"application/json"},body:JSON.stringify(body)});
 return {context:{request,env:{DB}},DB};
}
test("agent task API persists an authenticated, validated plan",async()=>{
 const {context,DB}=makeContext({action:"agent_create",goal:"Pesquisar documentação de workflows",steps:[{id:"docs",title:"Pesquisar docs",tool:"web_search",args:{query:"Cloudflare Workflows"}}]});
 const response=await onRequestPost(context),data=await response.json();
 assert.equal(response.status,201);
 assert.equal(data.task.status,"queued");
 assert.equal(data.task.totalSteps,1);
 assert.equal(DB.inserts.length,1);
});
test("agent task API rejects arbitrary executable tools",async()=>{
 const {context,DB}=makeContext({action:"agent_create",goal:"Executar comando",steps:[{id:"shell",tool:"powershell",args:{command:"whoami"}}]});
 const response=await onRequestPost(context),data=await response.json();
 assert.equal(response.status,400);
 assert.match(data.error,/Ferramenta não permitida/);
 assert.equal(DB.inserts.length,0);
});
test("agent task API rejects cross-origin writes",async()=>{
 const {context,DB}=makeContext({action:"agent_create",goal:"Pesquisar",steps:[{id:"s",tool:"web_search",args:{query:"abc"}}]},"https://alfred.example","https://evil.example");
 const response=await onRequestPost(context);
 assert.equal(response.status,403);
 assert.equal(DB.inserts.length,0);
});
