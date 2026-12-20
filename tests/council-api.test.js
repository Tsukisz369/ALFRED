import test from "node:test";
import assert from "node:assert/strict";
import { onRequestPost } from "../functions/api/council.js";

function emptyDb(){
  return {prepare(){return {bind(){return this;},async first(){return null;},async run(){return {meta:{changes:0}};}};}};
}

test("Council endpoint rejects cross-origin requests before processing",async()=>{
  const request=new Request("https://alfred.example/api/council",{
    method:"POST",
    headers:{Origin:"https://attacker.example","Content-Type":"application/json"},
    body:JSON.stringify({})
  });
  const response=await onRequestPost({request,env:{DB:emptyDb()}});
  assert.equal(response.status,403);
});

test("Council endpoint requires an authenticated session even for verifier fallback",async()=>{
  const request=new Request("https://alfred.example/api/council",{
    method:"POST",
    headers:{Origin:"https://alfred.example","Content-Type":"application/json"},
    body:JSON.stringify({question:"Question",primaryResponse:"Answer",primaryProvider:"gemini"})
  });
  const response=await onRequestPost({request,env:{DB:emptyDb()}});
  assert.equal(response.status,401);
});
