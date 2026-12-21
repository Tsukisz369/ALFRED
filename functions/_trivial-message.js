export function isSimpleConversationalMessage(value) {
  const raw = String(value || "").trim();
  if (!raw || raw.length > 110 || /[\n\r{};]/.test(raw) || raw.includes(String.fromCharCode(96).repeat(3))) return false;
  const normalized = raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
  if (/\b(api|codigo|programacao|debug|javascript|typescript|python|sql|worker|cloudflare|github|git|arquitetura|algoritmo|software|banco de dados|historiografia|academ\\w*|bibliografia|tese|dissertacao|artigo cientifico|pesquisa|fontes|lei vigente|cotacao|noticias|preco atual|clima|previsao do tempo)\b/.test(normalized)) return false;
  if (/\b(pesquise|pesquisar|busque|procure|consulte|navegue|execute|implemente|refatore|compare|analise|calcule|crie|envie|abra|acesse)\b/.test(normalized)) return false;
  return /\b(?:como se sente|como voce esta|como esta(?: voce| seu funcionamento)?|como vai|tudo bem|e voce|o que acha|o que pensa|porque|por que|como solucionar isso|como resolver isso|bom dia|boa tarde|boa noite|ola|oi|obrigado|obrigada|valeu)\b/.test(normalized);
}

export function isTrivialConversationMessage(value) {
  const raw = String(value || "").trim();
  if (!raw || raw.length > 64 || /[\n\r]/.test(raw)) return false;
  const normalized = raw.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
  return /^(?:oi|ola|bom dia|boa tarde|boa noite|e ai|tudo bem|tudo bem\?|como vai|obrigado|obrigada|muito obrigado|muito obrigada|valeu|agradeco|ate logo|tchau|ate mais)[.!?… ]*$/.test(normalized);
}
