import { json, getUser, rateLimit } from "../_auth.js";
import { searchWeb } from "../_web-search.js";
import { searchResearchSources } from "../_research-sources.js";

const STOPWORDS = new Set(["que","como","qual","quais","quem","quando","onde","para","por","com","uma","uns","das","dos","de","da","do","em","no","na","nos","nas","e","ou","a","o","as","os","um","sobre","the","and","for","with","from","into","about","pesquise","pesquisar","pesquisa","fontes","fonte","academica","academicas","academico","academicos","artigo","artigos","estudo","estudos","trabalho","trabalhos","bibliografia","referencias","referencia","encontre","buscar","busque","liste","indique","priorize","diretamente","abordem","formas","regime","apresente","autoria","ano","instituicao","periodico","doi","endereco","verificavel","explique","pertinencia","cada","tese","teses","dissertacao","dissertacoes"]);

function normalize(value) {
  return String(value || "").replace(/milirar/gi, "militar").toLocaleLowerCase("pt-BR").normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ").trim();
}

function isAcademicQuery(query) {
  return /\b(pesquis|fontes?|academ|artigos?|estudos?|bibliografia|referencias|teses?|dissertacoes?|historiograf|producao cientifica)\b/.test(normalize(query));
}

function queryTerms(query) {
  return normalize(query).split(" ").filter(term => term.length > 2 && !STOPWORDS.has(term)).slice(0, 12);
}

const TOPIC_ANCHORS = [
  "resistencia", "oposicao", "ditadura", "repressao", "tortura", "censura",
  "guerrilha", "guerrilheiro", "movimento", "sindical", "estudantil",
  "cangaco", "banditismo", "escravidao", "colonialismo"
];

function requiredTopicAnchors(query) {
  return queryTerms(query)
    .filter(term => TOPIC_ANCHORS.some(anchor => term.startsWith(anchor)))
    .slice(0, 2);
}

export function rankResearchResult(query, item) {
  const terms = queryTerms(query);
  if (!terms.length) return { ...item, relevance: 0, coverage: 0, titleMatches: 0, matchedTerms: [] };
  const title = normalize(item?.title);
  const body = normalize(String(item?.snippet || ""));
  const all = " " + title + " " + body + " ";
  const matchedTerms = terms.filter(term => all.includes(" " + term + " "));
  const titleMatches = terms.filter(term => (" " + title + " ").includes(" " + term + " ")).length;
  const coverage = matchedTerms.length / terms.length;
  const relevance = (titleMatches * 3 + (matchedTerms.length - titleMatches)) / (terms.length * 3);
  const scholarlyBoost = item?.kind === "scholarly" ? 0.12 : 0;
  return {
    ...item,
    relevance: Number(Math.min(1, relevance + scholarlyBoost).toFixed(3)),
    coverage: Number(coverage.toFixed(3)),
    titleMatches,
    matchedTerms,
  };
}

export function isRelevantResearchResult(query, item) {
  const ranked = rankResearchResult(query, item);
  const terms = queryTerms(query);
  if (!terms.length) return false;
  const academic = isAcademicQuery(query);
  if (academic && item?.kind !== "scholarly") return false;

  // Consultas sobre uma instituição precisam mencionar a própria instituição,
  // não apenas palavras genéricas como "universidade", "pesquisa" ou "acadêmico".
  const normalizedQuery = normalize(query);
  const normalizedText = normalize(String(item?.title || "") + " " + String(item?.snippet || ""));
  if (normalizedQuery.includes("uneb") || normalizedQuery.includes("universidade do estado da bahia")) {
    if (!normalizedText.includes("uneb") && !normalizedText.includes("universidade do estado da bahia")) return false;
  }

  // Em pesquisas acadêmicas temáticas, exigir os conceitos centrais evita
  // preencher a lista com estudos apenas tangenciais ao assunto solicitado.
  if (academic) {
    const anchors = requiredTopicAnchors(query);
    if (anchors.some(anchor => !normalizedText.includes(anchor))) return false;
  }

  const isInstitutionQuery = normalizedQuery.includes("uneb") || normalizedQuery.includes("universidade do estado da bahia");
  const minimumCoverage = academic ? 0.5 : isInstitutionQuery ? 0.34 : terms.length === 1 ? 1 : 0.5;
  return ranked.coverage >= minimumCoverage && (ranked.titleMatches >= 1 || (academic && ranked.coverage >= 0.67));
}

export function mergeResults(primary, research, query) {
  const merged = [], seen = new Set();
  const candidates = [...(primary || []), ...(research || [])];
  for (const item of candidates) {
    if (!item?.url || seen.has(item.url) || !isRelevantResearchResult(query, item)) continue;
    seen.add(item.url);
    merged.push(rankResearchResult(query, item));
  }
  return merged
    .sort((a, b) => b.relevance - a.relevance || b.coverage - a.coverage || a.title.localeCompare(b.title, "pt-BR"))
    .slice(0, 15);
}

export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, "search:" + user.id, 20, 60);
  if (!rate.ok) return json({ error: "Limite de 20 buscas por minuto atingido. Aguarde um pouco." }, 429, rate.headers);
  const query = new URL(request.url).searchParams.get("q") || "";
  if (isAcademicQuery(query)) {
    // Pesquisa acadêmica usa até sete fontes especializadas em uma única rodada.
    // Evita somar uma busca genérica e uma segunda busca acionada pelo modelo.
    const researchData = await searchResearchSources(query, env).catch(() => ({ results: [], engines: [], attempted: 0 }));
    const results = mergeResults([], researchData.results, query);
    return json({
      query, searched: true, results,
      researchSources: researchData.engines,
      researchSourcesAttempted: researchData.attempted,
      sufficientResults: results.length > 0,
      message: results.length ? null : "As fontes acadêmicas consultadas não retornaram registros com correspondência temática suficiente."
    }, 200, { "Cache-Control": "no-store" });
  }
  const result = await searchWeb(query);
  return json(result, 200, { "Cache-Control": "no-store" });
}

export async function onRequestOptions() { return new Response(null, { status: 204 }); }
