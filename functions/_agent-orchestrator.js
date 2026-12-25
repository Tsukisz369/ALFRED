/**
 * Alfred Agent Orchestrator
 * Deterministic plan validation, dependency scheduling and execution policy.
 * Model-generated plans are proposals: this module validates every step.
 */
export const TASK_STATES = Object.freeze(["queued","running","waiting_approval","needs_reconciliation","completed","failed","cancelled"]);
export const STEP_STATES = Object.freeze(["pending","ready","running","waiting_approval","succeeded","failed","blocked","needs_reconciliation"]);
export const MAX_TASK_STEPS = 12;
export const MAX_TASK_GOAL_CHARS = 4000;
export const MAX_STEP_ARGS_CHARS = 8000;

export const READ_ONLY_TOOLS = new Set([
  "web_search","qa_dataset_search","library_catalog_search",
  "github_list_files","github_read_file","github_review_pr","github_security_scan",
  "drive_list_files","drive_read_file","gmail_search",
  "youtube_search","youtube_get_transcript","home_list_devices"
]);
export const APPROVAL_TOOLS = new Set(["gmail_create_draft","home_control_device"]);

export function normalizeTaskText(value) {
  return String(value ?? "").normalize("NFC").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,"").trim();
}

export function validateTaskPlan(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("Plano inválido.");
  const goal = normalizeTaskText(input.goal);
  if (!goal || goal.length > MAX_TASK_GOAL_CHARS) throw new Error("Objetivo ausente ou excede 4.000 caracteres.");
  if (!Array.isArray(input.steps) || input.steps.length < 1 || input.steps.length > MAX_TASK_STEPS) throw new Error("O plano deve conter de 1 a 12 etapas.");
  const ids = new Set();
  const steps = input.steps.map((raw,index) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Error(`Etapa ${index+1} inválida.`);
    const id = String(raw.id || "").trim();
    if (!/^[a-zA-Z0-9_-]{1,48}$/.test(id) || ids.has(id)) throw new Error(`Identificador inválido ou duplicado na etapa ${index+1}.`);
    ids.add(id);
    const tool = String(raw.tool || "").trim();
    if (!READ_ONLY_TOOLS.has(tool) && !APPROVAL_TOOLS.has(tool)) throw new Error(`Ferramenta não permitida no orquestrador: ${tool || "ausente"}.`);
    const args = raw.args == null ? {} : raw.args;
    if (!args || typeof args !== "object" || Array.isArray(args) || JSON.stringify(args).length > MAX_STEP_ARGS_CHARS) throw new Error(`Argumentos inválidos na etapa ${id}.`);
    const dependsOn = Array.isArray(raw.dependsOn) ? [...new Set(raw.dependsOn.map(String))] : [];
    if (dependsOn.includes(id)) throw new Error(`Uma etapa não pode depender de si mesma: ${id}.`);
    return {
      id, title: normalizeTaskText(raw.title || `Etapa ${index+1}`).slice(0,120),
      description: normalizeTaskText(raw.description || "").slice(0,1200),
      tool, args, dependsOn,
      requiresApproval: APPROVAL_TOOLS.has(tool),
      status: "pending", attempts: 0, result: null, error: null,
      approvedAt: null, startedAt: null, completedAt: null,
    };
  });
  for (const step of steps) for (const dep of step.dependsOn) if (!ids.has(dep)) throw new Error(`Dependência inexistente ${dep} na etapa ${step.id}.`);
  const byId = new Map(steps.map(step=>[step.id,step]));
  const visiting = new Set(), visited = new Set();
  function visit(id) {
    if (visiting.has(id)) throw new Error("O plano contém dependência circular.");
    if (visited.has(id)) return;
    visiting.add(id);
    for (const dep of byId.get(id).dependsOn) visit(dep);
    visiting.delete(id); visited.add(id);
  }
  for (const step of steps) visit(step.id);
  return { goal, steps, version: 1 };
}

export function getReadySteps(plan) {
  const byId = new Map(plan.steps.map(step=>[step.id,step]));
  return plan.steps.filter(step => step.status === "pending" &&
    step.dependsOn.every(id => byId.get(id)?.status === "succeeded"));
}

export function refreshTaskState(plan) {
  if (plan.steps.every(step=>step.status==="succeeded" && step.evidence && (step.evidence.toolCallId || step.evidence.d1Log || step.evidence.httpStatus || step.evidence.url))) return "completed";
  if (plan.steps.some(step=>step.status==="succeeded" && !step.evidence)) return "needs_reconciliation";
  if (plan.steps.some(step=>step.status==="needs_reconciliation")) return "needs_reconciliation";
  if (plan.steps.some(step=>step.status==="waiting_approval")) return "waiting_approval";
  if (plan.steps.some(step=>step.status==="failed")) return "failed";
  if (plan.steps.some(step=>step.status==="running")) return "running";
  return "queued";
}

export function buildCoordinatorInstructions() {
  return [
    "ALFRED TASK COORDINATOR",
    "For complex requests, produce an explicit plan with outcome, ordered steps, dependencies, tools and acceptance criteria.",
    "Treat every plan as a proposal. The server validates tools, arguments, dependencies and permissions.",
    "Prefer independent read-only research steps first; parallelism is not assumed.",
    "Never claim a step is complete without a successful tool result or independently checkable evidence.",
    "Before any external write, publication, device action, deletion, purchase or message send, pause for explicit approval of that exact action.",
    "After ambiguous timeouts on side effects, mark needs_reconciliation; never blindly retry.",
    "Record concise checkpoints and preserve completed work. Re-plan only from the latest persisted state.",
    "Distinguish model conclusions from tool-verified facts. Report blockers, partial completion and uncertainty.",
    "Do not expose private chain-of-thought. Provide a concise plan, progress, evidence and result."
  ].join("\n");
}

export function summarizeTask(task) {
  const steps = Array.isArray(task?.steps) ? task.steps : [];
  return {
    id: task.id, goal: task.goal, status: task.status,
    totalSteps: steps.length,
    completedSteps: steps.filter(step=>step.status==="succeeded" && step.evidence && (step.evidence.toolCallId || step.evidence.d1Log || step.evidence.httpStatus || step.evidence.url)).length,
    pendingSteps: steps.filter(step=>step.status==="pending").length,
    approvalSteps: steps.filter(step=>step.status==="waiting_approval").length,
    reconciliationSteps: steps.filter(step=>step.status==="needs_reconciliation").length,
    updatedAt: task.updatedAt || null
  };
}

/** Preserve the exact persisted JSON string for compare-and-swap after in-memory approval transitions. */
export function storedTaskCheckpoint(row) { return typeof row?.plan_json === "string" ? row.plan_json : ""; }
