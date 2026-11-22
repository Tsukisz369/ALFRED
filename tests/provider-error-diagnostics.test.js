import test from "node:test";
import assert from "node:assert/strict";
import { erroDoProvedor } from "../functions/api/chat.js";

test("diagnóstico preserva status, código, provedor e modelo do upstream", () => {
  const error = erroDoProvedor("Gemini", "gemini-3.8-flash", 429, {
    error: {
      message: "Quota exceeded for requests",
      status: "RESOURCE_EXHAUSTED",
      code: 429
    }
  });
  assert.match(error.message, /Gemini HTTP 429/);
  assert.match(error.message, /gemini-3.8-flash/);
  assert.match(error.message, /Quota exceeded/);
  assert.equal(error.upstreamStatus, 429);
  assert.equal(error.upstreamCode, "RESOURCE_EXHAUSTED");
  assert.equal(error.provider, "Gemini");
  assert.equal(error.model, "gemini-3.8-flash");
});

test("diagnóstico aceita respostas de erro sem objeto error", () => {
  const error = erroDoProvedor("Cohere", "command-r7b-12-2024", 401, {
    message: "Invalid API key"
  });
  assert.match(error.message, /Cohere HTTP 401/);
  assert.match(error.message, /Invalid API key/);
  assert.equal(error.upstreamStatus, 401);
  assert.equal(error.upstreamCode, null);
});

test("mensagem do provedor é limitada para não devolver corpos enormes", () => {
  const error = erroDoProvedor("Groq", "openai/gpt-oss-20b", 500, {
    error: { message: "x".repeat(2000), code: "server_error" }
  });
  assert.ok(error.message.length < 900);
  assert.equal(error.upstreamCode, "server_error");
});
