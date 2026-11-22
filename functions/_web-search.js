const STOPWORDS = new Set(["que","como","qual","quais","quem","quando","onde","para","por","com","uma","uns","das","dos","de","da","do","em","no","na","nos","nas","e","ou","a","o","as","os","um","ser","foi","sao","sua","seu","sobre","lista","liste","todos","todas","ordem","cronologica"]);

export function normalizeSearchText(value) {
  return String(value || "").toLocaleLowerCase("pt-BR").normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ").trim();
}

function decodeHtml(value) {
  return String(value || "").replace(/&amp;/gi, "&").replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

function stripHtml(value) {
  return decodeHtml(String(value || "").replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")).trim();
}

function attribute(tag, name) {
  const attributes = [...tag.matchAll(/([a-z:-]+)\\s*=\\s*(?:"([^"]*)"|'([^']*)')/gi)];
  const found = attributes.find(item => item[1].toLowerCase() === name.toLowerCase());
  return decodeHtml(found?.[2] ?? found?.[3] ?? "");
}

function resolveDuckDuckGoUrl(raw) {
  try {
    const parsed = new URL(raw, "https://duckduckgo.com");
    const redirected = parsed.searchParams.get("uddg");
    const target = redirected || parsed.href;
    const url = new URL(target);
    if (!["http:", "https:"].includes(url.protocol)) return "";
    return url.origin + url.pathname.replace(/\/$/, "") + url.search;
  } catch { return ""; }
}

export function parseDuckDuckGoResults(html, query, limit = 8) {
  const source = String(html || "");
  const terms = normalizeSearchText(query).split(" ").filter(term => term.length > 1 && !STOPWORDS.has(term));
  if (!terms.length) return [];
  const anchors = [...source.matchAll(/<a\b[^>]*>/gi)];
  const results = [];
  const seen = new Set();

  for (const match of anchors) {
    const tag = match[0];
    if (!/\bresult__a\b/i.test(attribute(tag, "class"))) continue;
    const start = match.index;
    const close = source.indexOf("</a>", start);
    if (close < 0) continue;
    const title = stripHtml(source.slice(start + tag.length, close));
    const url = resolveDuckDuckGoUrl(attribute(tag, "href"));
    if (!title || !url || seen.has(url)) continue;

    const previousResult = source.lastIndexOf('class="result', start);
    const nextResult = source.indexOf('class="result', close + 4);
    const blockStart = previousResult >= 0 ? previousResult : Math.max(0, start - 500);
    const blockEnd = nextResult >= 0 ? nextResult : Math.min(source.length, close + 2200);
    const block = source.slice(blockStart, blockEnd);
    const snippetMatch = block.match(/<[^>]*class=["'][^"']*result__snippet[^"']*["'][^>]*>([\s\S]*?)<\/(?:a|div|td)>/i);
    const snippet = stripHtml(snippetMatch?.[1] || "");
    const titleText = normalizeSearchText(title);
    const haystack = normalizeSearchText(title + " " + snippet);
    const matched = terms.filter(term => haystack.includes(term));
    const coverage = matched.length / terms.length;
    const titleMatches = terms.filter(term => titleText.includes(term)).length;
    const relevance = (titleMatches * 3 + (matched.length - titleMatches)) / (terms.length * 3);
    if (coverage < (terms.length === 1 ? 1 : 0.34) || relevance < 0.22) continue;

    const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
    if (!host || /(^|\.)duckduckgo\.com$/.test(host) || /(^|\.)doubleclick\.net$/.test(host)) continue;
    seen.add(url);
    results.push({ title, snippet: snippet.slice(0, 700), url, source: host, relevance: Number(relevance.toFixed(3)), coverage: Number(coverage.toFixed(3)) });
  }
  return results.sort((a, b) => b.relevance - a.relevance || b.coverage - a.coverage).slice(0, limit);
}

export async function searchWeb(query) {
  const cleanQuery = String(query || "").trim().slice(0, 400);
  if (!cleanQuery) return { results: [], query: cleanQuery, searched: false, sufficientResults: false };
  const queries = [cleanQuery];
  if (/smogon|pok[eé]mon|pokemon|competitive pok[eé]mon/i.test(cleanQuery) && !/site:smogon\.com/i.test(cleanQuery)) {
    const terms = cleanQuery.replace(/\b(qual|quais|quem|trajet[oó]ria|hist[oó]ria|do|da|de|na|no|sobre)\b/gi, " ").replace(/\s+/g, " ").trim();
    queries.push('site:smogon.com/forums "' + terms.replace(/["']/g, "") + '"');
  }
  const responses = await Promise.allSettled(queries.map(async q => {
    const response = await fetch("https://html.duckduckgo.com/html/?q=" + encodeURIComponent(q) + "&kl=br-pt", {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; AlfredAssistant/1.0)", "Accept": "text/html" },
      signal: AbortSignal.timeout(9000)
    });
    if (!response.ok) throw new Error("Busca externa HTTP " + response.status);
    return parseDuckDuckGoResults(await response.text(), cleanQuery, 8);
  }));
  const merged = [];
  const seen = new Set();
  for (const response of responses) {
    if (response.status !== "fulfilled") continue;
    for (const item of response.value) {
      if (seen.has(item.url)) continue;
      seen.add(item.url);
      merged.push(item);
    }
  }
  const legalQuery = /\b(juizado|processo judicial|indenização|defensoria|lei vigente|jurisprudência|stf|stj|direito do consumidor|procon)\b/i.test(cleanQuery);
  const filtered = merged.filter(item => !legalQuery || /(^|\.)(gov\.br|jus\.br|stf\.jus\.br|stj\.jus\.br|cnj\.jus\.br)$/.test(item.source));
  const results = filtered.sort((a, b) => b.relevance - a.relevance || b.coverage - a.coverage).slice(0, 5);
  return { results, query: cleanQuery, searched: true, sufficientResults: results.length > 0,
    message: results.length ? null : "A pesquisa externa foi tentada, mas não encontrou resultados com correspondência suficiente." };
}
