import test from "node:test";
import assert from "node:assert/strict";
import { shouldUseAgentRoles, buildAgentRolePlan, buildRoleInstructions, assessExecution } from "../functions/_agent-roles.js";

test("role pipeline stays off for fast requests and activates for complex requests", () => {
  assert.equal(shouldUseAgentRoles({ route: "fast" }, "Explique brevemente."), false);
  const prompt = "Implemente uma arquitetura de autenticação segura. Compare as opções, defina etapas, adicione testes e valide a implantação sem alterar o contrato atual.";
  assert.equal(shouldUseAgentRoles({ route: "deep" }, prompt), true);
  const plan = buildAgentRolePlan(prompt);
  assert.ok(plan.steps.length >= 1 && plan.steps.length <= 6);
  assert.match(buildRoleInstructions(plan, "Português brasileiro"), /PLANNER/);
  assert.match(buildRoleInstructions(plan, "Português brasileiro"), /ASSESSOR/);
});

test("completion assessment requires verifiable evidence for tool executions", () => {
  assert.equal(assessExecution({ text: "Resposta", toolCalls: [] }).status, "unverified");
  assert.equal(assessExecution({ text: "Resposta", toolCalls: [{ ok: true }] }).status, "unverified");
  const assessed = assessExecution({ text: "Resposta", toolCalls: [{ ok: true, evidence: { toolCallId: "call-123" } }] });
  assert.equal(assessed.status, "completed");
  assert.equal(assessed.verified, true);
  assert.equal(assessExecution({ text: "Resposta", toolCalls: [{ ok: false, status: "pending" }] }).status, "needs_evidence");
  assert.equal(assessExecution({ text: "Resposta", toolCalls: [{ ok: false, status: "prepared" }, { ok: true, evidence: { toolCallId: "call-2" } }] }).status, "completed");
  assert.equal(assessExecution({ text: "Resposta", toolCalls: [{ ok: false, errorCode: "stale_state" }] }).status, "unverified");
});
