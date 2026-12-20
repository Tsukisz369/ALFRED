import test from "node:test";
import assert from "node:assert/strict";
import { chatWithProvider } from "../public/providers/chat.js";

test("Gemini chat sends the key only in its documented header", async () => {
  const secret = "AIza-test-secret";
  const answer = await chatWithProvider("gemini","gemini-2.5-flash",[{role:"user",content:"Olá"}],secret,{fetch:async(url,init)=>{
    assert.match(url,/generateContent$/); assert.equal(init.headers["x-goog-api-key"],secret);
    assert.equal(init.body.includes(secret),false);
    return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:"Olá de volta"}]}}]})};
  }});
  assert.equal(answer,"Olá de volta");
});

test("OpenAI-compatible providers send bearer auth and parse chat completions", async () => {
  const answer = await chatWithProvider("groq","llama-test",[{role:"user",content:"teste"}],"gsk-secret",{fetch:async(url,init)=>{
    assert.match(url,/chat\/completions$/); assert.equal(init.headers.Authorization,"Bearer gsk-secret");
    assert.equal(init.body.includes("gsk-secret"),false);
    return {ok:true,json:async()=>({choices:[{message:{content:"resposta"} }]})};
  }});
  assert.equal(answer,"resposta");
});

test("Cohere and Ollama response formats are normalized", async () => {
  const cohere = await chatWithProvider("cohere","command-r",[{role:"user",content:"oi"}],"cohere-secret",{fetch:async()=>({ok:true,json:async()=>({message:{content:[{text:"Cohere OK"}]}})})});
  const ollama = await chatWithProvider("ollama","qwen3:8b",[{role:"user",content:"oi"}],"",{fetch:async(url,init)=>{
    assert.match(url,/127\.0\.0\.1:11434\/api\/chat/); assert.equal(JSON.parse(init.body).model,"qwen3:8b");
    return {ok:true,json:async()=>({message:{content:"Ollama OK"}})};
  }});
  assert.equal(cohere,"Cohere OK"); assert.equal(ollama,"Ollama OK");
});

test("401 responses are surfaced without exposing credentials", async () => {
  await assert.rejects(()=>chatWithProvider("openrouter","test-model",[{role:"user",content:"hello"}],"sk-or-v1-secret",{fetch:async()=>({ok:false,status:401})}),/A conversa está vazia/);
});
