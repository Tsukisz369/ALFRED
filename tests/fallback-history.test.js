import test from "node:test";
import assert from "node:assert/strict";
import { buildFallbackHistory } from "../functions/api/fallback.js";

test("fallback mantém a conversa completa recente, não apenas as últimas oito mensagens", () => {
  const messages = Array.from({ length: 44 }, (_, i) => ({
    role: i % 2 ? "assistant" : "user",
    content: "Mensagem " + i
  }));
  const history = buildFallbackHistory(messages, "pergunta atual");
  assert.equal(history.length, 44);
  assert.equal(history[0].content, "Mensagem 0");
  assert.equal(history.at(-1).content, "Mensagem 43");
});

test("fallback limita o contexto total sem exceder cinquenta e cinco mil caracteres", () => {
  const messages = Array.from({ length: 60 }, (_, i) => ({
    role: i % 2 ? "assistant" : "user",
    content: "x".repeat(2000)
  }));
  const history = buildFallbackHistory(messages, "pergunta atual");
  const total = history.reduce((sum, message) => sum + message.content.length, 0);
  assert.ok(history.length <= 60);
  assert.ok(total <= 55000);
  assert.ok(total > 50000);
});

test("fallback descarta mensagens com papéis ou conteúdos inválidos", () => {
  const history = buildFallbackHistory([
    { role: "system", content: "não enviar" },
    { role: "user", content: "pergunta" },
    { role: "assistant", content: 123 },
    { role: "assistant", content: "resposta" }
  ], "pergunta atual");
  assert.deepEqual(history, [
    { role: "user", content: "pergunta" },
    { role: "assistant", content: "resposta" }
  ]);
});
