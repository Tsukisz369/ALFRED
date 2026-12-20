import test from "node:test";
import assert from "node:assert/strict";
import { normalizarMensagemCloudflare } from "../functions/_cloudflare-ai.js";

test("normaliza partes de texto do histórico para content string", () => {
  const result = normalizarMensagemCloudflare({
    role: "user",
    content: [{ type: "text", text: "Pesquise " }, { type: "text", text: "fontes acadêmicas." }]
  });
  assert.equal(result.role, "user");
  assert.equal(result.content, "Pesquise \nfontes acadêmicas.");
  assert.equal(typeof result.content, "string");
});

test("substitui content null de mensagem assistant com tool call por string vazia", () => {
  const result = normalizarMensagemCloudflare({
    role: "assistant",
    content: null,
    tool_calls: [{ id: "call-1", type: "function", function: { name: "web_search", arguments: "{}" } }]
  });
  assert.equal(result.content, "");
  assert.equal(typeof result.content, "string");
  assert.equal(result.tool_calls.length, 1);
});

test("normaliza mensagens tool e preserva metadados de chamada", () => {
  const result = normalizarMensagemCloudflare({
    role: "tool", name: "web_search", tool_call_id: "call-1",
    content: [{ text: "resultado" }]
  });
  assert.equal(result.content, "resultado");
  assert.equal(result.name, "web_search");
  assert.equal(result.tool_call_id, "call-1");
});
