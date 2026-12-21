import { buildGovernancePrompt } from "./_governance.js";

export function buildCouncilAuditPrompt({ question, primaryResponse, primaryProvider }) {
  const q = String(question || "").trim().slice(0, 12000);
  const answer = String(primaryResponse || "").trim().slice(0, 18000);
  if (!q || !answer) throw new TypeError("Pergunta e resposta primária são obrigatórias para a auditoria.");
  return [
    "You are an independent verifier. Audit the primary answer; do not rewrite it.",
    "Return ONLY valid JSON with this exact shape:",
    '{"status":"approved"|"flagged","issues":[{"severity":"low"|"medium"|"high","message":"...","evidence":"..."}],"confidenceDelta":0}',
    "Flag unsupported factual claims, missing attribution, invalid reasoning, uncertainty presented as certainty, and conflicts with the governance policy.",
    "Do not invent sources or facts. If the answer is opinion or creative writing, do not demand citations for subjective statements.",
    "An empty issues array is appropriate only when no material issue was found. This is a limited review, not proof of truth.",
    "Original provider: " + String(primaryProvider || "unknown").slice(0,80),
    "Question:\n" + q,
    "Primary answer to audit:\n" + answer,
    "Governance policy:\n" + buildGovernancePrompt({ task:"independent cross-model audit", toolsEnabled:false })
  ].join("\n\n");
}

export function normalizeCouncilAudit(text, { verifierProvider = null, latencyMs = 0 } = {}) {
  const source = String(text || "").trim();
  let parsed = null;
  try { parsed = JSON.parse(source); }
  catch {
    const match = source.match(/\{[\s\S]*\}/);
    if (match) try { parsed = JSON.parse(match[0]); } catch {}
  }
  const valid = parsed && typeof parsed === "object" && !Array.isArray(parsed);
  const issues = valid && Array.isArray(parsed.issues)
    ? parsed.issues.slice(0,20).map(issue => ({
        severity: ["low","medium","high"].includes(issue?.severity) ? issue.severity : "medium",
        message: String(issue?.message || "Issue not described").slice(0,800),
        evidence: String(issue?.evidence || "").slice(0,1200)
      }))
    : [];
  const malformed = !valid || !["approved","flagged"].includes(parsed.status) || !Array.isArray(parsed.issues);
  const status = malformed || parsed.status === "flagged" || issues.length ? "flagged" : "approved";
  const confidenceDelta = malformed ? -0.15 : Math.max(-0.5, Math.min(0.25, Number(parsed.confidenceDelta) || 0));
  if (malformed) issues.unshift({
    severity:"high",
    message:"The verifier did not return the required structured audit; approval was withheld.",
    evidence:source.slice(0,600)
  });
  return {
    status,
    issues,
    confidenceDelta,
    verifierProvider: verifierProvider ? String(verifierProvider).slice(0,80) : null,
    latencyMs: Math.max(0, Math.round(Number(latencyMs) || 0))
  };
}

export function councilFallback(verifierProvider = null) {
  return {
    status:"flagged",
    issues:[{
      severity:"medium",
      message:"Independent verification was unavailable. The primary response remains unaudited.",
      evidence:"No independent verifier completed the audit."
    }],
    confidenceDelta:-0.1,
    verifierProvider:verifierProvider ? String(verifierProvider).slice(0,80) : null,
    latencyMs:0
  };
}
