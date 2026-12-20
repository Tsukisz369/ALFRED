import test from "node:test";
import assert from "node:assert/strict";
import { summarizeTraceInput } from "../functions/_learning.js";

test("classifies coding requests", () => {
  assert.equal(summarizeTraceInput("Corrija este bug em TypeScript").task_type, "coding");
});

test("classifies research and increases complexity", () => {
  const result = summarizeTraceInput("Pesquise fontes e referências acadêmicas em profundidade:\n" + "1. Pergunta\n".repeat(12));
  assert.equal(result.task_type, "research");
  assert.ok(result.complexity >= 3);
});

test("does not persist or return user text in trace summary", () => {
  const secret = "texto privado muito específico";
  const result = summarizeTraceInput(secret);
  assert.equal(JSON.stringify(result).includes(secret), false);
});
