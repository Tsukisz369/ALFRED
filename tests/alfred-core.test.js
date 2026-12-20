import test from "node:test";
import assert from "node:assert/strict";
import "../public/alfred-core.js";

const core = globalThis.ALFRED_CORE;

test("Alfred Core is embedded and has a versioned editorial corpus", () => {
  assert.ok(core);
  assert.match(core.version, /^\d+\.\d+\.\d+$/);
  assert.equal(core.count, 81);
});

test("Alfred Core answers a greeting without external services", () => {
  const result = core.answer("oi");
  assert.equal(result.matched, true);
  assert.match(result.text, /Alfred Core/);
});

test("Alfred Core retrieves relevant history knowledge", () => {
  const result = core.answer("história e historiografia: fontes, documentos e temporalidade");
  assert.equal(result.matched, true);
  assert.match(result.text, /fonte|document/i);
  assert.equal(result.category, "História");
});

test("Alfred Core refuses to invent answers outside its corpus", () => {
  const result = core.answer("qual é a cotação exata do dólar agora?");
  assert.equal(result.matched, false);
  assert.match(result.text, /não encontrei|nao encontrei/i);
});

test("Alfred Core search is bounded and deterministic", () => {
  const first = core.search("método científico e evidências", 3);
  const second = core.search("método científico e evidências", 3);
  assert.deepEqual(first.map(x => x.id), second.map(x => x.id));
  assert.ok(first.length <= 3);
});
