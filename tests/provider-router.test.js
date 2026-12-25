import test from "node:test";
import assert from "node:assert/strict";
import { createProviderTransport, resolveProviderAlias } from "../functions/_provider-router.js";

test("logical aliases use configured route overrides without exposing credentials", () => {
  assert.deepEqual(resolveProviderAlias({ alias: "planning", selectedProvider: "groq", selectedModel: "fast-model", env: { ALFRED_PLANNING_PROVIDER: "openrouter", ALFRED_PLANNING_MODEL: "reasoning-model" } }), {
    alias: "planning", provider: "openrouter", model: "reasoning-model", configuredOverride: true,
  });
  assert.equal(resolveProviderAlias({ alias: "fast", selectedProvider: "groq", selectedModel: "small" }).provider, "groq");
});

test("provider transport injects environment credential only at outbound fetch", async () => {
  const transport = createProviderTransport({ env: { GROQ_API_KEY: "server-secret" } });
  assert.equal(transport.isConfigured("groq"), true);
  const original = globalThis.fetch;
  let captured;
  globalThis.fetch = async (url, init) => {
    captured = { url: String(url), authorization: new Headers(init.headers).get("Authorization") };
    return new Response("{}", { status: 200 });
  };
  try {
    const response = await transport.fetch("fast", "groq", "https://api.groq.com/openai/v1/chat/completions", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    assert.equal(response.status, 200);
    assert.equal(captured.authorization, "Bearer server-secret");
    assert.equal(captured.url, "https://api.groq.com/openai/v1/chat/completions");
  } finally {
    globalThis.fetch = original;
  }
});

test("provider transport rejects local or non-HTTPS upstream endpoints", async () => {
  const transport = createProviderTransport({ env: { GROQ_API_KEY: "secret" } });
  await assert.rejects(() => transport.fetch("general", "groq", "http://localhost:8787/api", {}), /HTTPS/);
});

test("BYOK remains request-scoped and is not written into the environment", async () => {
  const request = new Request("https://alfred.example/api/chat", { headers: { "X-Alfred-Provider-Key": "ephemeral-key" } });
  const env = {};
  const transport = createProviderTransport({ request, env });
  const original = globalThis.fetch;
  let authorization = "";
  globalThis.fetch = async (_url, init) => { authorization = new Headers(init.headers).get("Authorization"); return new Response("{}", { status: 200 }); };
  try {
    await transport.fetch("general", "groq", "https://api.groq.com/openai/v1/chat/completions", {});
    assert.equal(authorization, "Bearer ephemeral-key");
    assert.deepEqual(env, {});
  } finally { globalThis.fetch = original; }
});

test("auto route prioritizes Gemini, then Groq, then Cohere, with Granite last", () => {
  const env = {
    GEMINI_API_KEY: "gemini-secret",
    GROQ_API_KEY: "groq-secret",
    COHERE_API_KEY: "cohere-secret",
    AI: { run() {} },
    ALFRED_FAST_PROVIDER: "cloudflare",
    ALFRED_FAST_MODEL: "@cf/ibm-granite/granite-4.0-h-micro",
  };
  assert.deepEqual(resolveProviderAlias({ alias:"fast", selectedProvider:"auto", selectedModel:"auto", env }), {
    alias:"fast",
    provider:"gemini",
    model:"gemini-3.5-flash-lite",
    configuredOverride:false,
    auto:true,
    fallbackOrder:["gemini","groq","cohere","cloudflare"],
  });
  assert.deepEqual(resolveProviderAlias({ alias:"general", selectedProvider:"auto", selectedModel:"auto", env:{ GROQ_API_KEY:"g", COHERE_API_KEY:"c", AI:{run(){}} } }).provider, "groq");
  assert.equal(resolveProviderAlias({ alias:"fast", selectedProvider:"auto", selectedModel:"auto", env:{ COHERE_API_KEY:"c", AI:{run(){}} } }).provider, "cohere");
  assert.equal(resolveProviderAlias({ alias:"fast", selectedProvider:"auto", selectedModel:"auto", env:{ AI:{run(){}} } }).provider, "cloudflare");
});

test("manual provider selection and configured aliases remain unchanged", () => {
  const result = resolveProviderAlias({ alias:"fast", selectedProvider:"cloudflare", selectedModel:"granite", env:{ ALFRED_FAST_PROVIDER:"cloudflare", ALFRED_FAST_MODEL:"configured-model" } });
  assert.equal(result.provider, "cloudflare");
  assert.equal(result.model, "configured-model");
  assert.equal(result.auto, false);
});
