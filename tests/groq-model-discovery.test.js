import test from "node:test";
import assert from "node:assert/strict";
import { normalizarModelosGroq } from "../functions/api/models/groq.js";

test("catálogo Groq mantém modelos de texto ativos e ordena os modelos úteis primeiro", () => {
  const models = normalizarModelosGroq({ data: [
    { id: "whisper-large-v3", active: true },
    { id: "canopylabs/orpheus-v1-english", active: true },
    { id: "meta-llama/llama-prompt-guard-2-22m", active: true },
    { id: "qwen/qwen3.8-27b", active: true, context_window: 131072 },
    { id: "openai/gpt-oss-120b", active: true, max_completion_tokens: 65536 },
    { id: "openai/gpt-oss-20b", active: true },
    { id: "disabled-model", active: false }
  ] });
  assert.deepEqual(models.map(model => model.id), [
    "openai/gpt-oss-20b", "openai/gpt-oss-120b", "qwen/qwen3.8-27b"
  ]);
  assert.equal(models[2].context_window, 131072);
  assert.equal(models[1].max_completion_tokens, 65536);
});

test("catálogo Groq vazio ou inválido não inventa modelos", () => {
  assert.deepEqual(normalizarModelosGroq({}), []);
  assert.deepEqual(normalizarModelosGroq({ data: [{ id: 4 }, null] }), []);
});
