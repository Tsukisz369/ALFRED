import test from "node:test";
import assert from "node:assert/strict";
import { buildQaSearchPlan } from "../functions/api/qa.js";

test("busca MKQA e Natural Questions em todos os idiomas por padrão", () => {
  const plan = buildQaSearchPlan("French Revolution");
  assert.deepEqual(plan.terms, ["french", "revolution"]);
  assert.equal(plan.language, "auto");
  assert.equal(plan.dataset, "all");
  assert.doesNotMatch(plan.where, /language=/);
  assert.doesNotMatch(plan.where, /dataset=/);
  assert.equal(plan.binds.length, 4);
  assert.match(plan.broadWhere, / OR /);
  assert.equal(plan.broadBinds.length, 4);
});

test("permite restringir explicitamente idioma e dataset", () => {
  const plan = buildQaSearchPlan("French Revolution", { language: "en", dataset: "natural-questions", limit: 4 });
  assert.ok(plan.where.startsWith("language=? AND dataset=?"));
  assert.deepEqual(plan.binds, ["en", "natural-questions", "%french%", "%french%", "%revolution%", "%revolution%"]);
  assert.equal(plan.limit, 4);
});

test("a consulta acentuada gera termos sem diacríticos e preserva fallback OR", () => {
  const plan = buildQaSearchPlan("Te amo como se não houvesse amanhã");
  assert.deepEqual(plan.terms, ["amo", "houvesse", "amanha"]);
  assert.match(plan.broadWhere, / OR /);
});
