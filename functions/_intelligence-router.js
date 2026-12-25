const DEEP = ["codigo","bug","debug","programacao","implementar","refatorar","arquitetura","algoritmo","matematica","calcule","derive","analise","compare","avalie","estrategia","historiografia","pesquisa","fontes","academ","contrato","financeir","planejamento","projeto","sistema","sql","typescript","javascript","python","worker","cloudflare","github","pull request"];
const TOOLS = ["pesquise","pesquisar","busque","procure","consulte","navegue","execute","implemente","crie","envie","atualize","verifique","localize","cite"];
export function classifyIntelligenceRoute(value) {
  const text = String(value || "").trim();
  const q = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (!q || /^(oi|ola|bom dia|boa tarde|boa noite|obrigado|obrigada|valeu|thanks|hello|hi)[.!?… ]*$/.test(q)) return { route: "fast", score: 0, reason: "short_conversation" };
  let score = Math.min(5, Math.floor(text.length / 700));
  for (const word of DEEP) if (q.includes(word)) { score += 3; break; }
  for (const word of TOOLS) if (q.includes(word)) { score += 2; break; }
  if (q.includes("\n") || ["passos","etapas","requisitos","criterios","vantagens","desvantagens","tabela","exemplos"].some(x => q.includes(x))) score += 1;
  if (["traduza","traducao","translate","resuma","resumo","simplifique"].some(x => q.includes(x)) && text.length < 1200 && !TOOLS.some(x => q.includes(x))) score = Math.max(0, score - 2);
  return { route: score >= 3 ? "deep" : "fast", score, reason: score >= 3 ? "reasoning_or_tool_intent" : "short_or_transformative_task" };
}
export function selectIntelligentHistory(messages, route = "deep", options = {}) {
  const list = Array.isArray(messages) ? messages : [];
  const maxMessages = route === "fast" ? 8 : Math.max(8, Math.min(24, Number(options.maxMessages) || 18));
  const maxChars = route === "fast" ? 12000 : Math.max(16000, Math.min(56000, Number(options.maxChars) || 42000));
  const selected = []; let chars = 0;
  for (let i = list.length - 1; i >= 0 && selected.length < maxMessages; i--) {
    const item = list[i]; if (!item || !["user","assistant"].includes(item.role) || typeof item.content !== "string") continue;
    if (selected.length && chars + item.content.length > maxChars) continue;
    selected.push({ role: item.role, content: item.content }); chars += item.content.length;
  }
  selected.reverse();
  const lastUser = [...list].reverse().find(item => item?.role === "user" && typeof item.content === "string");
  if (lastUser && !selected.some(item => item.role === "user" && item.content === lastUser.content)) selected.push({ role: "user", content: lastUser.content });
  return selected;
}