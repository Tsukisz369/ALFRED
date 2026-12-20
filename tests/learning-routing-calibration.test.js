import test from "node:test";
import assert from "node:assert/strict";
import { recommendModel, summarizeTraceInput } from "../functions/_learning.js";
import { readFile } from "node:fs/promises";

const architecturePrompt = "Explique como você estruturaria uma aplicação multimodelo com roteamento inteligente, ferramentas e fallback automático.";

test("pedidos curtos de arquitetura de software são classificados como engenharia de software", () => {
  const result = summarizeTraceInput(architecturePrompt);
  assert.equal(result.task_type, "coding");
  assert.ok(result.complexity >= 3, "arquitetura multimodelo não deve receber complexidade zero");
  assert.ok(result.complexity <= 8);
});

test("Amazon Ergo integra o conjunto elegível e é candidato prioritário para engenharia de software", async () => {
  const result = await recommendModel({
    db: { prepare() { return { bind() { return { all: async () => ({ results: [] }) }; } }; } },
    query: architecturePrompt,
    availableModels: [
      { model_id: "openrouter:amazon/ergo-1.0", provider: "openrouter", label: "Amazon Ergo 1.0" },
      { model_id: "groq:openai/gpt-oss-120b", provider: "groq", label: "GPT-OSS 120B" },
    ],
  });
  assert.equal(result.task, "coding");
  assert.equal(result.recommended, "openrouter:amazon/ergo-1.0");
  assert.match(result.reason, /heurística inicial/i);
});

test("histórico de inferências é associado ao ID canônico provider:model", async () => {
  const sqlSeen = [];
  const db = {
    prepare(sql) {
      sqlSeen.push(sql);
      return {
        bind() {
          return {
            all: async () => sql.includes("alfred_learning_traces")
              ? { results: [{ model_id: "openrouter:amazon/ergo-1.0", samples: 3, successes: 3, avg_latency_ms: 12000, avg_quality: 4.5 }] }
              : { results: [] },
          };
        },
      };
    },
  };
  const result = await recommendModel({
    db,
    query: architecturePrompt,
    availableModels: [
      { model_id: "openrouter:amazon/ergo-1.0", provider: "openrouter", label: "Amazon Ergo 1.0" },
      { model_id: "groq:openai/gpt-oss-120b", provider: "groq", label: "GPT-OSS 120B" },
    ],
  });
  const ergo = result.candidates.find(item => item.model_id === "openrouter:amazon/ergo-1.0");
  assert.equal(ergo.samples, 3);
  assert.ok(sqlSeen.some(sql => /provider\s*\|\|\s*':'\s*\|\|\s*model_id/.test(sql)));
  assert.match(result.reason, /histórico/i);
});

test("UI reconhece o Ergo e não oferece troca quando ele já está selecionado", async () => {
  const [ui, page, endpoint] = await Promise.all([
    readFile(new URL("../public/learning-recommendation.js", import.meta.url), "utf8"),
    readFile(new URL("../public/index.html", import.meta.url), "utf8"),
    readFile(new URL("../functions/api/learning/recommend.js", import.meta.url), "utf8"),
  ]);
  assert.match(ui, /"openrouter:amazon\/ergo-1\.0":\s*\{\s*preset:"openrouter-ergo"/);
  assert.match(ui, /selectedPreset === model\.preset/);
  assert.match(page, /nivelComplexidade:\s*classificarComplexidadePergunta\(texto, modo\)/);
  assert.match(endpoint, /"openrouter:amazon\/ergo-1\.0",\s*"openrouter"/);
});
