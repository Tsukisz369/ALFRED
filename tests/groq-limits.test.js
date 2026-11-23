import test from "node:test";
import assert from "node:assert/strict";
import {
  GROQ_MODEL_LIMITS,
  estimarTokensGroq,
  reservarCotaGroq,
} from "../functions/api/chat.js";
import { normalizarModelosGroq } from "../functions/api/models/groq.js";

test("limites Groq refletem os limites informados pela organização", () => {
  assert.deepEqual(GROQ_MODEL_LIMITS["allam-2-7b"], { rpm: 30, rpd: 7000, tpm: 6000, tpd: 500000 });
  assert.deepEqual(GROQ_MODEL_LIMITS["openai/gpt-oss-20b"], { rpm: 30, rpd: 1000, tpm: 8000, tpd: 200000 });
  assert.deepEqual(GROQ_MODEL_LIMITS["openai/gpt-oss-120b"], { rpm: 30, rpd: 1000, tpm: 8000, tpd: 200000 });
  assert.deepEqual(GROQ_MODEL_LIMITS["qwen/qwen3.8-27b"], { rpm: 30, rpd: 1000, tpm: 8000, tpd: 200000 });
  assert.deepEqual(GROQ_MODEL_LIMITS["openai/gpt-oss-safeguard-20b"], { rpm: 3, rpd: 1000, tpm: 2000, tpd: 200000 });
});

test("catálogo só expõe modelos de conversa com limites conhecidos", () => {
  const models = normalizarModelosGroq({ data: [
    { id: "allam-2-7b", active: true },
    { id: "openai/gpt-oss-20b", active: true },
    { id: "openai/gpt-oss-120b", active: true },
    { id: "openai/gpt-oss-safeguard-20b", active: true },
    { id: "qwen/qwen3.8-27b", active: true },
    { id: "meta-llama/llama-prompt-guard-2-22m", active: true },
    { id: "whisper-large-v3", active: true },
    { id: "canopylabs/orpheus-v1-english", active: true },
    { id: "model-without-known-limits", active: true },
    { id: "openai/gpt-oss-20b-inactive", active: false },
  ] });
  assert.deepEqual(models.map(model => model.id), [
    "openai/gpt-oss-20b",
    "allam-2-7b",
    "openai/gpt-oss-120b",
    "qwen/qwen3.8-27b",
    "openai/gpt-oss-safeguard-20b",
  ]);
  assert.equal(models[0].limits.tpm, 8000);
});

test("estimativa inclui prompt de sistema e limite de saída", () => {
  assert.equal(estimarTokensGroq([{ content: "1234" }], 100, "1234"), 102);
});

test("reserva rejeita modelos sem limite definido e modelos especializados", async () => {
  const unknown = await reservarCotaGroq({}, "model-unknown", [], 500);
  const specialized = await reservarCotaGroq({}, "meta-llama/llama-prompt-guard-2-22m", [], 500);
  assert.equal(unknown.ok, false);
  assert.equal(unknown.status, 400);
  assert.equal(specialized.ok, false);
  assert.equal(specialized.status, 400);
});


test("reserva espaço para duas rodadas de function calling sem ultrapassar o TPM", async () => {
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            run: async () => ({ success: true }),
            first: async () => ({ requests: 1, tokens: values[3] || 1 }),
          };
        },
      };
    },
  };
  const reservation = await reservarCotaGroq(
    db,
    "openai/gpt-oss-20b",
    [{ role: "user", content: "Leia meu README do GitHub conectado." }],
    1800,
    "Você é Alfred.",
    Date.now(),
    true
  );
  assert.equal(reservation.ok, true);
  assert.equal(reservation.toolCalling, true);
  assert.ok(reservation.reserveTokens <= reservation.limits.tpm);
  assert.ok(reservation.maxOutputTokens >= 128);
});

test("reserva Groq desativa ferramentas quando não há espaço para duas rodadas", async () => {
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            run: async () => ({ success: true }),
            first: async () => ({ requests: 1, tokens: values[3] || 1 }),
          };
        },
      };
    },
  };
  const reservation = await reservarCotaGroq(
    db,
    "openai/gpt-oss-20b",
    [{ role: "user", content: "x".repeat(25000) }],
    1800,
    "",
    Date.now(),
    true
  );
  assert.equal(reservation.ok, true);
  assert.equal(reservation.toolCalling, false);
  assert.ok(reservation.reserveTokens <= reservation.limits.tpm);
});
