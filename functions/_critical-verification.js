const CRITICAL = /\b(c[oó]digo|programa|implementa|arquitet|matem[aá]tica|calcule|hist[oó]ria|historiografia|decis[aã]o|recomenda|pesquisa|fonte|refer[eê]ncia|jur[ií]dic|m[eé]dic|financeir|invest|diagn[oó]stic)\b/i;
const SIMPLE = /^(?:oi|ol[aá]|bom dia|boa tarde|boa noite|obrigad[oa]|valeu|tudo bem|ok|certo)[.!?\s]*$/i;

export function shouldVerifyCritical(prompt, route = "deep") {
  const text = String(prompt || "").trim();
  if (!text || text.length < 40 || route === "fast" || SIMPLE.test(text)) return false;
  return CRITICAL.test(text);
}

export function assessCriticalEvidence({ prompt, evidence = [], citations = [], toolCalls = [] } = {}) {
  const items = [
    ...(Array.isArray(evidence) ? evidence : []),
    ...(Array.isArray(citations) ? citations : []),
    ...(Array.isArray(toolCalls) ? toolCalls.filter(call => call?.ok && call?.evidence) : []),
  ];
  const count = items.filter(item => item && (typeof item === "string" || item.url || item.source || item.toolCallId || item.ref)).length;
  const verified = count > 0;
  return { verified, evidenceCount: count, verificationRoute: "evidence-presence", required: shouldVerifyCritical(prompt) };
}
