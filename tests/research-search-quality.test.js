import test from "node:test";
import assert from "node:assert/strict";
import { searchResearchSources } from "../functions/_research-sources.js";
import { isRelevantResearchResult, mergeResults } from "../functions/api/search.js";

const QUERY = "Pesquise fontes academicas sobre a resistência a ditadura milirar";
const ACADEMIC_QUERY = "Pesquise fontes acadêmicas sobre a resistência à ditadura militar no Brasil. Priorize artigos, dissertações e teses que abordem diretamente organizações, movimentos e formas de oposição ao regime. Apresente autoria, ano, instituição ou periódico, DOI ou endereço verificável e explique a pertinência de cada fonte.";

test("normaliza erro de digitação e não penaliza palavras de comando em pesquisa acadêmica", () => {
  const result = {
    title: "Fontes sobre organizações de resistência à ditadura civil-militar no Brasil",
    snippet: "Artigo acadêmico que discute documentos e possibilidades de investigação.",
    url: "https://example.org/artigo",
    source: "Periódico acadêmico",
    kind: "scholarly"
  };
  assert.equal(isRelevantResearchResult(QUERY, result), true);
  assert.equal(isRelevantResearchResult(QUERY, { ...result, kind: "encyclopedia" }), false);
});

test("prioriza resultados acadêmicos e remove resultados genéricos da lista final", () => {
  const scholarly = {
    title: "Resistência à ditadura militar no Brasil: organizações e fontes",
    snippet: "Estudo historiográfico sobre a resistência política.",
    url: "https://example.org/scholarly",
    source: "Crossref", kind: "scholarly"
  };
  const encyclopedia = {
    title: "Ditadura militar no Brasil",
    snippet: "Resumo enciclopédico.",
    url: "https://example.org/wiki",
    source: "Wikipedia", kind: "encyclopedia"
  };
  const merged = mergeResults([encyclopedia], [scholarly], QUERY);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].url, scholarly.url);
});

test("pesquisa acadêmica expande consultas e consulta índices/repositórios acadêmicos", async () => {
  const original = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async input => {
    const url = String(input);
    urls.push(url);
    if (url.includes("api.crossref.org")) {
      return new Response(JSON.stringify({ message: { items: [{
        title: ["Resistência à ditadura militar no Brasil: fontes e organizações"],
        URL: "https://doi.org/10.1000/resistencia",
        author: [{ given: "Ana", family: "Silva" }],
        published: { "date-parts": [[2020]] }
      }] } }), { status: 200 });
    }
    if (url.includes("api.openalex.org")) {
      return new Response(JSON.stringify({ results: [{
        display_name: "Organizações de resistência à ditadura militar brasileira",
        doi: "https://doi.org/10.1000/openalex",
        authorships: []
      }] }), { status: 200 });
    }
    if (url.includes("html.duckduckgo.com")) {
      const domain = new URL(url).searchParams.get("q").match(/site:([^ ]+)/)?.[1] || "periodicos.example.org";
      const title = "Resistência à ditadura militar no Brasil: estudo e documentação";
      return new Response('<a class="result__a" href="https://' + domain + '/artigo">' + title + '</a><div class="result__snippet">Pesquisa historiográfica sobre organizações de resistência.</div>', { status: 200 });
    }
    throw new Error("URL inesperada: " + url);
  };
  try {
    const result = await searchResearchSources(QUERY);
    assert.equal(result.academic, true);
    assert.ok(result.queries.some(q => q.includes("resistencia ditadura militar")));
    assert.ok(result.engines.find(item => item.name === "Crossref").count > 0);
    assert.ok(result.engines.find(item => item.name === "OpenAlex").count > 0);
    assert.ok(result.engines.find(item => item.name === "SciELO").count > 0);
    assert.equal(urls.filter(url => url.includes("api.crossref.org")).length, 1);
    assert.equal(urls.filter(url => url.includes("api.openalex.org")).length, 1);
    assert.ok(urls.length <= 7, "a pesquisa acadêmica deve ficar limitada a sete subrequests externos");
    assert.ok(result.results.every(item => item.kind === "scholarly"));
  } finally {
    globalThis.fetch = original;
  }
});

test("consulta acadêmica completa usa sete fontes, no máximo seis conexões simultâneas e não polui a consulta", async () => {
  const original = globalThis.fetch;
  const urls = [];
  let active = 0;
  let maxActive = 0;
  globalThis.fetch = async input => {
    const url = String(input);
    urls.push(url);
    active++;
    maxActive = Math.max(maxActive, active);
    try {
      await new Promise(resolve => setTimeout(resolve, 8));
      if (url.includes("api.crossref.org")) {
        return new Response(JSON.stringify({ message: { items: [{
          title: ["Organizações de resistência à ditadura militar no Brasil"],
          abstract: "<jats:p>Organizações e movimentos de oposição à ditadura militar brasileira.</jats:p>",
          URL: "https://doi.org/10.1000/academic",
          DOI: "10.1000/academic",
          author: [{ given: "Ana", family: "Silva" }],
          published: { "date-parts": [[2021]] },
          "container-title": ["Revista de História"]
        }] } }), { status: 200 });
      }
      if (url.includes("api.openalex.org")) {
        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      }
      if (url.includes("html.duckduckgo.com")) {
        const domain = new URL(url).searchParams.get("q").match(/site:([^ ]+)/)?.[1] || "example.org";
        return new Response('<a class="result__a" href="https://' + domain + '/resistencia">Organizações de resistência à ditadura militar no Brasil</a><div class="result__snippet">Movimentos de oposição ao regime militar brasileiro.</div>', { status: 200 });
      }
      throw new Error("URL inesperada: " + url);
    } finally {
      active--;
    }
  };
  try {
    const result = await searchResearchSources(ACADEMIC_QUERY);
    assert.equal(result.academic, true);
    assert.equal(result.queries.length, 1);
    assert.match(result.queries[0], /resistencia.*ditadura.*militar.*brasil/i);
    for (const noise of ["priorize", "artigos", "dissertacoes", "formas", "regime", "autoria", "verificavel"]) {
      assert.equal(result.queries[0].includes(noise), false, "consulta não deve conter instrução: " + noise);
    }
    assert.equal(urls.length, 7, "sete fontes especializadas, uma consulta por fonte");
    assert.ok(maxActive <= 6, "não ultrapassa o limite de seis conexões simultâneas");
    const crossref = result.results.find(item => item.source === "Crossref");
    assert.equal(crossref.authors[0], "Ana Silva");
    assert.equal(crossref.year, 2021);
    assert.equal(crossref.doi, "10.1000/academic");
    assert.equal(crossref.journal, "Revista de História");
    assert.match(crossref.snippet, /movimentos de oposição à ditadura militar brasileira/i);
  } finally {
    globalThis.fetch = original;
  }
});

test("rejeita estudo apenas tangencial que não aborda resistência à ditadura", () => {
  const tangential = {
    title: "Crimes contra a humanidade no Brasil pós-ditadura militar",
    snippet: "Dissertação sobre justiça de transição e responsabilização estatal.",
    url: "https://example.org/pos-ditadura",
    source: "Repositório universitário",
    kind: "scholarly"
  };
  assert.equal(isRelevantResearchResult(QUERY, tangential), false);
  assert.equal(mergeResults([], [tangential], QUERY).length, 0);
});

test("aceita estudo que aborda os dois conceitos centrais, mesmo sem repetir todos os termos", () => {
  const relevant = {
    title: "Organizações de resistência durante a ditadura brasileira",
    snippet: "Pesquisa histórica sobre a oposição ao regime.",
    url: "https://example.org/resistencia-ditadura",
    source: "Periódico acadêmico",
    kind: "scholarly"
  };
  assert.equal(isRelevantResearchResult(QUERY, relevant), true);
});
