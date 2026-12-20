export function isTrivialConversationMessage(value) {
  const raw = String(value || "").trim();
  if (!raw || raw.length > 64 || /[\\n\\r]/.test(raw)) return false;
  const normalized = raw.normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toLocaleLowerCase("pt-BR");
  return /^(?:oi|ola|bom dia|boa tarde|boa noite|e ai|tudo bem|tudo bem\\?|como vai|obrigado|obrigada|muito obrigado|muito obrigada|valeu|agradeco|ate logo|tchau|ate mais)[.!?… ]*$/.test(normalized);
}
