import test from "node:test";
import assert from "node:assert/strict";
import { limiteTokensDeSaida } from "../functions/api/chat.js";
import { readFile } from "node:fs/promises";

const chatSource = await readFile(new URL("../functions/api/chat.js", import.meta.url), "utf8");

test("perguntas comuns mantêm o orçamento padrão de saída", () => {
  assert.equal(limiteTokensDeSaida([{ role: "user", content: "Olá, como vai?" }], "gemini"), 1800);
  assert.equal(limiteTokensDeSaida([{ role: "user", content: "Olá, como vai?" }], "openrouter"), 1500);
});

test("pedidos para compilar conversas recebem orçamento ampliado", () => {
  const messages = [
    { role: "user", content: "Pergunta original e contexto extenso. ".repeat(300) },
    { role: "assistant", content: "Resposta anterior. ".repeat(300) },
    { role: "user", content: "Organize todas as perguntas e respostas desta conversa em um bloco único sem perder nada." }
  ];
  assert.ok(limiteTokensDeSaida(messages, "gemini") > 1800);
  assert.ok(limiteTokensDeSaida(messages, "openrouter") > 1500);
});

test("orçamento ampliado tem teto de seis mil tokens", () => {
  const messages = [
    { role: "user", content: "Material. ".repeat(30000) },
    { role: "user", content: "Compile tudo na íntegra." }
  ];
  assert.equal(limiteTokensDeSaida(messages, "gemini"), 6000);
});

test("rota principal calcula o limite antes de despachar para qualquer provedor", () => {
  const declaration = chatSource.indexOf("const outputLimit = limiteTokensDeSaida(messages, provider);");
  const dispatch = chatSource.indexOf("result = await callGemini(KEYS.gemini, model, messages, systemPrompt, outputLimit);");
  assert.notEqual(declaration, -1, "o limite é calculado dentro da rota");
  assert.ok(dispatch > declaration, "o limite é calculado antes da primeira chamada de API");
  for (const provider of ["callGemini", "callGroq", "callOpenRouter", "callMiniMax", "callCohere"]) {
    assert.match(chatSource, new RegExp(provider + "\\([^;]*outputLimit\\)"));
  }
});
