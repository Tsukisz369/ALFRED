import test from "node:test";
import assert from "node:assert/strict";
import { httpRequest } from "../src/net/http-client.js";

test("HTTP client uses standard fetch outside Tauri", async()=>{
  const marker={ok:true};
  const result=await httpRequest("https://example.test",{method:"GET"},{isTauri:false,fetch:async(url,init)=>{assert.equal(url,"https://example.test");assert.equal(init.method,"GET");return marker;}});
  assert.equal(result,marker);
});
test("HTTP client uses the native Tauri transport inside Tauri",async()=>{
  const marker={status:200};
  const result=await httpRequest("https://api.groq.com/openai/v1/models",{method:"GET"},{isTauri:true,tauriFetch:async(url)=>{assert.match(url,/api.groq.com/);return marker;}});
  assert.equal(result,marker);
});
