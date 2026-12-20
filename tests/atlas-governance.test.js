import test from "node:test";
import assert from "node:assert/strict";
import { chatWithProvider } from "../public/providers/chat.js";
import * as browserGovernance from "../public/governance.js";
import * as workerGovernance from "../functions/_governance.js";
import { buildGovernancePrompt as browserPolicy } from "../public/governance.js";
import { buildGovernancePrompt as canonicalPolicy } from "../functions/_governance.js";

const cases=[
 ["gemini","gemini-2.5-flash","AIza-test"],
 ["groq","llama-3.3-70b-versatile","gsk-test"],
 ["openrouter","openai/gpt-4o-mini","sk-or-v1-test"],
 ["cohere","command-r-plus","cohere-test"],
 ["mistral","mistral-large-latest","mistral-test"],
 ["ollama","qwen3:8b",""],
 ["lmstudio","local-model",""]
];
function response(provider){
 if(provider==="gemini") return {candidates:[{content:{parts:[{text:"ok"}]}}]};
 if(provider==="ollama") return {message:{content:"ok"}};
 if(provider==="cohere") return {message:{content:[{text:"ok"}]}};
 return {choices:[{message:{content:"ok"}}]};
}
test("all seven providers receive the same Atlas governance policy as system context",async()=>{
 for(const [provider,model,key] of cases){
  let payload;
  await chatWithProvider(provider,model,[{role:"user",content:"Responda com precisão."}],key,{fetch:async(_url,init)=>{payload=JSON.parse(init.body);return {ok:true,json:async()=>response(provider)};}});
  const systemText=provider==="gemini"?payload.systemInstruction.parts.map(p=>p.text).join("\n"):payload.messages.filter(m=>m.role==="system").map(m=>m.content).join("\n");
  assert.match(systemText,/GOVERNANÇA ALFRED/);
  assert.match(systemText,/Não invente números/);
 }
});
test("Worker and browser expose the same governance API and exact policy text",()=>{
 assert.deepEqual(Object.keys(workerGovernance).sort(),Object.keys(browserGovernance).sort());
 for(const task of ["","regression","pesquisa acadêmica","segurança"]){
  assert.equal(browserPolicy({task}),canonicalPolicy({task}));
 }
 assert.equal(browserPolicy({task:"regression"}),browserGovernance.buildGovernancePrompt({task:"regression"}));
});
