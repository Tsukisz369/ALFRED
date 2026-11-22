const MONTHS = {
  january:"janeiro", february:"fevereiro", march:"março", april:"abril", may:"maio", june:"junho",
  july:"julho", august:"agosto", september:"setembro", october:"outubro", november:"novembro", december:"dezembro",
  janeiro:"janeiro", fevereiro:"fevereiro", marco:"março", abril:"abril", maio:"maio", junho:"junho",
  julho:"julho", agosto:"agosto", setembro:"setembro", outubro:"outubro", novembro:"novembro", dezembro:"dezembro"
};

function extractPeriod(text) {
  const value = String(text || "");
  const english = value.match(/\b(from\s+)?(January|February|March|April|May|June|July|August|September|October|November|December)\s+(20\d{2})(?:\s+(?:to|–|-)\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(20\d{2}))?/i);
  if (english) {
    const start = MONTHS[english[2].toLowerCase()] + " de " + english[3];
    const end = english[4] ? MONTHS[english[4].toLowerCase()] + " de " + english[5] : null;
    return end && end !== start ? start + " a " + end : start;
  }
  const numeric = value.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/);
  return numeric ? numeric[0] : null;
}

function extractStats(text) {
  const value = String(text || "");
  const stats = [];
  const record = value.match(/\b(?:overall\s+)?record\s*[:：]?\s*(\d+)\s*[-–]\s*(\d+)(?:\s*[-–]\s*(\d+))?/i);
  if (record) stats.push("registro " + record[1] + "-" + record[2] + (record[3] ? "-" + record[3] : ""));
  const winrate = value.match(/\b(\d+(?:\.\d+)?)\s*%\s*(?:win\s*rate|wins?)/i) || value.match(/\b(\d+(?:\.\d+)?)\s*%\s*winrate\b/i);
  if (winrate) stats.push(winrate[1].replace(".", ",") + "% de vitórias");
  const rank = value.match(/\brank\s*#?\s*(\d+)/i);
  if (rank) stats.push("posição #" + rank[1]);
  const score = value.match(/\bplayer\s+score\s*[:：]?\s*(-?\d+)/i);
  if (score) stats.push("pontuação " + score[1]);
  return [...new Set(stats)];
}

function cleanSnippet(value) {
  return String(value || "").replace(/\s+/g, " ").trim();
}

export function synthesizeResearchEvidence(query, results = []) {
  const usable = (Array.isArray(results) ? results : []).filter(item => item && item.url && item.title);
  if (!usable.length) return null;
  const entries = usable.map(item => {
    const snippet = cleanSnippet(item.snippet);
    return { ...item, snippet, period: extractPeriod(item.title + " " + snippet), stats: extractStats(item.title + " " + snippet) };
  });
  const dated = entries.filter(item => item.period);
  const ordered = [...entries].sort((a, b) => {
    if (a.period && !b.period) return -1;
    if (!a.period && b.period) return 1;
    return (b.relevance || 0) - (a.relevance || 0);
  });
  const lines = [];
  lines.push("**O que consegui confirmar");
  lines.push("");
  lines.push("A pesquisa encontrou " + usable.length + " fonte" + (usable.length === 1 ? "" : "s") + " relacionada(s) a “" + String(query || "").trim().replace(/[\r\n]/g, " ").slice(0, 180) + "”. Abaixo está uma síntese baseada somente nos títulos e trechos retornados; ela não equivale a um histórico completo da carreira.");
  lines.push("");
  if (dated.length) {
    lines.push("**Registros com referência temporal**");
    for (const item of ordered.filter(entry => entry.period)) {
      lines.push("- **" + item.period + ":** " + item.title + (item.snippet ? " — " + item.snippet : ""));
    }
    lines.push("");
  } else {
    lines.push("**Registros encontrados**");
    for (const item of ordered) lines.push("- **" + item.title + ":** " + (item.snippet || "O resultado não forneceu um resumo textual."));
    lines.push("");
  }
  const stats = entries.flatMap(item => item.stats.map(stat => ({ stat, title: item.title })));
  if (stats.length) {
    lines.push("**Estatísticas explicitamente presentes nas fontes**");
    for (const item of stats) lines.push("- " + item.stat + " — conforme “" + item.title + "”.");
    lines.push("");
  }
  if (usable.length === 1) {
    lines.push("**Limite da pesquisa:** encontrei apenas um registro útil. Portanto, não há base suficiente para afirmar uma evolução cronológica, comparar temporadas ou descrever toda a trajetória. Os dados acima devem ser tratados como um recorte.");
  } else {
    lines.push("**Limite da pesquisa:** os resultados são recortes de páginas diferentes. Datas, resultados e estatísticas só podem ser atribuídos às respectivas fontes; a ausência de um evento nos resultados não significa que ele não ocorreu.");
  }
  lines.push("");
  lines.push("**Fontes consultadas**");
  for (let i = 0; i < usable.length; i++) {
    const item = usable[i];
    lines.push("[" + (i + 1) + "] [" + item.title + "](" + item.url + ")");
  }
  return lines.join("\n");
}
