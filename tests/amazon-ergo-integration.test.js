import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { limiteTokensDeSaida } from "../functions/api/chat.js";

const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
const backend = await readFile(new URL("../functions/api/chat.js", import.meta.url), "utf8");

test("Amazon Ergo está disponível no catálogo manual do OpenRouter", () => {
  assert.match(html, /"openrouter-ergo": "amazon\/ergo-1\.0"/);
  assert.match(html, /Amazon Ergo 1\.0 · agentes e engenharia de software/);
});

test("roteamento automático prioriza Ergo para tarefas de engenharia de software", () => {
  assert.ok(html.includes(String.raw`const trabalhoAgente = /\b(código`));
  assert.match(html, /const ordem = trabalhoAgente \? \[\["openrouter", "openrouter-ergo"\]/);
  assert.match(html, /"revisão de código"/);
  assert.match(html, /"agente de código"/);
});

test("Ergo recebe orçamento de saída maior, sem elevar o orçamento dos demais modelos", () => {
  assert.equal(limiteTokensDeSaida([{ role: "user", content: "Olá" }], "openrouter"), 1500);
  assert.equal(limiteTokensDeSaida([{ role: "user", content: "Olá" }], "openrouter", "amazon/ergo-1.0"), 3000);
  const long = [{ role: "user", content: "Analise este projeto. ".repeat(2500) }];
  assert.equal(limiteTokensDeSaida(long, "openrouter", "amazon/ergo-1.0"), 12000);
  assert.equal(limiteTokensDeSaida(long, "openrouter", "openrouter/free"), 6000);
});

test("integração reaproveita function calling e preserva metadados de raciocínio no histórico", () => {
  assert.match(backend, /callOpenRouter\(KEYS\.openrouter, model/);
  assert.match(backend, /history\.push\(message\)/);
  assert.match(backend, /tools: normalizarFerramentasOpenAI/);
});

test("timeouts do Ergo são ampliados apenas para o modelo Amazon", () => {
  assert.match(html, /provider === "openrouter" && model === "amazon\/ergo-1\.0" \? 65000 : 18000/);
  assert.match(backend, /provider === "OpenRouter" && model === "amazon\/ergo-1\.0" \? 65000 : 20000/);
});
