const MAX_PLAN_STEPS = 6;

function normalize(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

export function shouldUseAgentRoles(route, prompt) {
  return route?.route === "deep" && normalize(prompt).length >= 80;
}

export function buildAgentRolePlan(prompt) {
  const source = String(prompt || "").trim();
  if (!source) return { version: 1, steps: [] };
  const chunks = source.split(/\n+|(?<=[.!?])\s+(?=[A-ZÀ-Ý0-9])/u)
    .map(normalize).filter(Boolean);
  const unique = [...new Set(chunks)].slice(0, MAX_PLAN_STEPS);
  const steps = (unique.length ? unique : [normalize(source)]).map((item, index) => ({
    id: "p" + (index + 1),
    objective: item.slice(0, 360),
    role: "executor",
    alias: index === 0 ? "general" : "fast",
  }));
  return { version: 1, steps };
}

export function buildRoleInstructions(plan, language = "Português brasileiro") {
  if (!plan?.steps?.length) return "";
  const outline = plan.steps.map((step, index) => (index + 1) + ". " + step.objective).join("\n");
  return "\n\nPIPELINE DE PAPÉIS (tarefa complexa):\nPLANNER: use esta decomposição objetiva como roteiro, corrigindo dependências quando necessário; não exponha raciocínio privado.\nEXECUTOR: execute apenas etapas autorizadas, usando ferramentas quando necessárias e preservando evidências retornadas.\nASSESSOR: antes de responder, confira cobertura dos objetivos, erros de ferramenta e evidências; sinalize pendências em vez de declarar conclusão sem suporte.\nPlano inicial:\n" + outline + "\nIdioma obrigatório: " + language + ".";
}

export function assessExecution({ text, toolCalls = [], plan } = {}) {
  const calls = Array.isArray(toolCalls) ? toolCalls : [];
  const evidence = calls.flatMap(call => {
    const item = call?.evidence;
    if (!call?.ok || !item || !(item.toolCallId || item.httpStatus || item.url || item.d1Log)) return [];
    return [item];
  });
  const failed = calls.filter(call => !call?.ok).length;
  const hasText = typeof text === "string" && text.trim().length > 0;
  const status = calls.length
    ? (evidence.length > 0 && failed === 0 ? "completed" : "unverified")
    : "unverified";
  return {
    status,
    evidenceCount: evidence.length,
    failedToolCalls: failed,
    plannedSteps: Array.isArray(plan?.steps) ? plan.steps.length : 0,
    verified: status === "completed" && hasText,
  };
}
