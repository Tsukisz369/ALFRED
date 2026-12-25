import test from "node:test";
import assert from "node:assert/strict";
import { shouldVerifyCritical, assessCriticalEvidence } from "../functions/_critical-verification.js";

test("critical verification never runs on greetings or short fast-path prompts", () => {
  assert.equal(shouldVerifyCritical("Oi, tudo bem?"), false);
  assert.equal(shouldVerifyCritical("Faça um cálculo matemático detalhado desta equação.", "fast"), false);
  assert.equal(shouldVerifyCritical("Faça um cálculo matemático detalhado desta equação."), true);
});

test("verification requires explicit evidence", () => {
  assert.equal(assessCriticalEvidence({prompt:"Pesquise e compare fatos históricos com fontes confiáveis."}).verified, false);
  assert.equal(assessCriticalEvidence({prompt:"Pesquise e compare fatos históricos com fontes confiáveis.",evidence:[{url:"https://example.org"}]}).verified, true);
});
