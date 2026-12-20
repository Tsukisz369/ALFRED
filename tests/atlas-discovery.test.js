import test from "node:test";
import assert from "node:assert/strict";
import { PROVIDERS, detectProviderFromKey } from "../public/providers/catalog.js";
import { discoverModels } from "../public/providers/discovery.js";

test("catalog includes requested hosted and local providers", () => {
  assert.deepEqual(PROVIDERS.map(p=>p.id), ["gemini","groq","openrouter","cohere","mistral","ollama","lmstudio"]);
  for (const provider of PROVIDERS) assert.ok(provider.createKeyUrl && provider.docsUrl && provider.modelsEndpoint);
});

test("detects explicit key prefixes without guessing ambiguous providers", () => {
  assert.equal(detectProviderFromKey("AIza" + "a".repeat(30)), "gemini");
  assert.equal(detectProviderFromKey("gsk_" + "a".repeat(30)), "groq");
  assert.equal(detectProviderFromKey("sk-or-v1-" + "a".repeat(30)), "openrouter");
  assert.equal(detectProviderFromKey("not-a-key"), null);
});

test("parses Gemini models and filters non-generation models", async () => {
  const models = await discoverModels("gemini", "AIza-test", { fetch: async (url, init) => {
    assert.match(url, /v1beta\/models/); assert.equal(init.headers["x-goog-api-key"], "AIza-test");
    return { ok:true, json:async()=>({models:[{name:"models/gemini-pro",displayName:"Gemini Pro",inputTokenLimit:32768,supportedGenerationMethods:["generateContent"]},{name:"models/embed",supportedGenerationMethods:["embedContent"]}]}) };
  }});
  assert.equal(models.length, 1); assert.equal(models[0].id, "gemini-pro"); assert.equal(models[0].contextWindow,32768);
});

test("parses OpenAI-compatible models", async () => {
  const models = await discoverModels("groq", "gsk-test", { fetch: async (_url, init) => {
    assert.equal(init.headers.Authorization, "Bearer gsk-test");
    return {ok:true,json:async()=>({data:[{id:"llama-3.3",context_length:131072}]})};
  }});
  assert.equal(models[0].id,"llama-3.3"); assert.equal(models[0].contextWindow,131072);
});

test("rejects unauthorized API keys without leaking credential", async () => {
  await assert.rejects(()=>discoverModels("openrouter","sk-or-v1-secret",{fetch:async()=>({ok:false,status:401})}),/Chave inválida/);
});

test("local providers can discover without an API key", async () => {
  const models = await discoverModels("ollama","",{fetch:async()=>({ok:true,json:async()=>({models:[{name:"qwen3:8b"}]})})});
  assert.equal(models[0].id,"qwen3:8b");
});

test("does not put API keys in URL or request body", async () => {
  const secret = "sk-or-v1-super-secret-test";
  await discoverModels("openrouter", secret, { fetch: async (url, init) => {
    assert.equal(String(url).includes(secret), false);
    assert.equal(init.body, undefined);
    assert.equal(init.headers.Authorization, "Bearer " + secret);
    return {ok:true,json:async()=>({data:[{id:"openai/gpt-test"}]})};
  }});
});

test("unknown context windows remain null, not zero", async () => {
  const models = await discoverModels("groq", "gsk-test", {fetch:async()=>({ok:true,json:async()=>({data:[{id:"model-without-context"}]})})});
  assert.equal(models[0].contextWindow, null);
});
