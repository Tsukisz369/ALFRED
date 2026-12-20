import test from "node:test";
import assert from "node:assert/strict";
import {
  recommendModel,
  recordTrace,
  summarizeTraceInput,
} from "../functions/_learning.js";

function fakeDb(rows = []) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        bind(...params) {
          return {
            async all() {
              calls.push({ sql, params });
              return { results: rows };
            },
            async run() {
              calls.push({ sql, params });
              return { success: true };
            },
          };
        },
      };
    },
  };
}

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

test("filters empirical history by the classified task", async () => {
  const db = fakeDb([]);
  await recommendModel({
    db,
    query: "Corrija este bug em TypeScript",
    availableModels: [{ model_id: "groq:openai/gpt-oss-120b" }],
  });
  assert.match(db.calls[0].sql, /WHERE task_type = \?/);
  assert.equal(db.calls[0].params[0], "coding");
});

test("uses successful same-task history to improve model ranking", async () => {
  const db = fakeDb([{
    model_id: "cloudflare:cloudflare-gptoss20b",
    samples: 8,
    successes: 8,
    avg_latency_ms: 250,
    avg_quality: 4.8,
  }]);
  const result = await recommendModel({
    db,
    query: "Implemente uma API em JavaScript",
    availableModels: [
      { model_id: "groq:openai/gpt-oss-120b" },
      { model_id: "cloudflare:cloudflare-gptoss20b" },
    ],
  });
  assert.equal(result.task, "coding");
  assert.equal(result.recommended, "cloudflare:cloudflare-gptoss20b");
  assert.equal(result.candidates[0].samples, 8);
});

test("returns a safe empty recommendation when no provider is configured", async () => {
  const result = await recommendModel({ db: fakeDb(), query: "Olá", availableModels: [] });
  assert.equal(result.recommended, null);
  assert.deepEqual(result.candidates, []);
  assert.match(result.reason, /Nenhum modelo configurado/);
});

test("records only bounded technical trace fields, never prompt text", async () => {
  const db = fakeDb();
  const secret = "não registrar este conteúdo";
  const ok = await recordTrace(db, {
    provider: "groq",
    model_id: "openai/gpt-oss-120b",
    task_type: "coding",
    latency_ms: 999999,
    success: false,
    quality_score: 8,
    prompt: secret,
  });
  assert.equal(ok, true);
  assert.deepEqual(db.calls[0].params, ["groq", "openai/gpt-oss-120b", "coding", 600000, 0, 5]);
  assert.equal(JSON.stringify(db.calls).includes(secret), false);
});

test("rejects incomplete traces and tolerates a missing database", async () => {
  assert.equal(await recordTrace(null, { provider: "groq", model_id: "model" }), false);
  const db = fakeDb();
  assert.equal(await recordTrace(db, { provider: "groq" }), false);
  assert.equal(db.calls.length, 0);
});
