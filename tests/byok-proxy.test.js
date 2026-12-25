import test from "node:test";
import assert from "node:assert/strict";
import { resolveProviderCredential, BYOK_HEADER_NAME } from "../functions/_byok.js";

function requestWithKey(value) {
  return { headers: { get: name => name.toLowerCase() === BYOK_HEADER_NAME.toLowerCase() ? value : null } };
}

test("client BYOK key takes precedence over environment secret without mutating env", () => {
  const env = { GEMINI_API_KEY: "server-secret" };
  const result = resolveProviderCredential({ request: requestWithKey("client-secret"), provider: "gemini", env });
  assert.deepEqual(result, { ok: true, key: "client-secret", source: "client", byok: true });
  assert.equal(env.GEMINI_API_KEY, "server-secret");
});

test("environment credential remains fallback when BYOK header is absent", () => {
  const result = resolveProviderCredential({ request: requestWithKey(null), provider: "groq", env: { GROQ_API_KEY: "server-groq" } });
  assert.deepEqual(result, { ok: true, key: "server-groq", source: "environment", byok: false });
});

test("BYOK header is rejected for unsupported providers and malformed values", () => {
  assert.equal(resolveProviderCredential({ request: requestWithKey("secret"), provider: "cloudflare" }).ok, false);
  assert.equal(resolveProviderCredential({ request: requestWithKey(" secret "), provider: "gemini" }).ok, false);
  assert.equal(resolveProviderCredential({ request: requestWithKey("a".repeat(4097)), provider: "gemini" }).ok, false);
});

test("credential resolver is stateless and does not persist credentials", () => {
  const env = {};
  const request = requestWithKey("ephemeral-secret");
  const result = resolveProviderCredential({ request, provider: "openrouter", env });
  assert.equal(result.byok, true);
  assert.equal(JSON.stringify(env).includes("ephemeral-secret"), false);
  assert.deepEqual(Object.keys(env), []);
});

test("Venice accepts an ephemeral BYOK key and uses VENICE_API_KEY as server fallback", () => {
  const byok = resolveProviderCredential({ request: requestWithKey("venice-client-key"), provider: "venice", env: { VENICE_API_KEY: "venice-server-key" } });
  assert.deepEqual(byok, { ok: true, key: "venice-client-key", source: "client", byok: true });
  const configured = resolveProviderCredential({ request: requestWithKey(null), provider: "venice", env: { VENICE_API_KEY: "venice-server-key" } });
  assert.deepEqual(configured, { ok: true, key: "venice-server-key", source: "environment", byok: false });
  const missing = resolveProviderCredential({ request: requestWithKey(null), provider: "venice", env: {} });
  assert.deepEqual(missing, { ok: true, key: null, source: "missing", byok: false });
});
