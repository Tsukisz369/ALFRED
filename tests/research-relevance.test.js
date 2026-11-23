import test from "node:test";
import assert from "node:assert/strict";
import { rankResearchResult, isRelevantResearchResult, mergeResults } from "../functions/api/search.js";
import { searchCorpusCatalog } from "../functions/api/corpus.js";

test("resultados acadêmicos sem correspondência são descartáveis para uma consulta UNEB", () => {
  const irrelevant = rankResearchResult(
    "UNEB Universidade do Estado da Bahia iniciativas acadêmicas",
    { title: "Gestão do conhecimento em empresas de software", snippet: "Estudo de práticas empresariais.", url: "https://example.org/a" }
  );
  const relevant = rankResearchResult(
    "UNEB Universidade do Estado da Bahia iniciativas acadêmicas",
    { title: "UNEB anuncia novas iniciativas acadêmicas", snippet: "Universidade do Estado da Bahia amplia projetos.", url: "https://example.org/b" }
  );
  assert.equal(irrelevant.coverage, 0);
  assert.ok(relevant.coverage >= 0.34);
  assert.equal(isRelevantResearchResult("UNEB Universidade do Estado da Bahia iniciativas acadêmicas", irrelevant), false);
  assert.equal(isRelevantResearchResult("UNEB Universidade do Estado da Bahia iniciativas acadêmicas", relevant), true);
});

test("resultados genéricos não passam por coincidência de uma palavra em pesquisa ampla", () => {
  const query = "Revolução Francesa causas políticas e sociais";
  const irrelevant = { title: "Política empresarial e gestão de equipes", snippet: "Estudo social de organizações.", url: "https://example.org/irrelevante" };
  const relevant = { title: "Revolução Francesa: causas e consequências", snippet: "Transformações políticas e sociais na França.", url: "https://example.org/relevante" };
  assert.equal(isRelevantResearchResult(query, irrelevant), false);
  assert.equal(isRelevantResearchResult(query, relevant), true);
  assert.deepEqual(mergeResults([irrelevant], [relevant], query).map(item => item.url), ["https://example.org/relevante"]);
});

test("catálogo humanístico encontra Marx, Engels e materialismo histórico", () => {
  const results = searchCorpusCatalog("Marx Engels materialismo histórico");
  const marx = results.find(item => item.id === "marx-engels");
  assert.ok(marx);
  assert.ok(marx.sources.some(source => source.title === "Marxists Internet Archive"));
  assert.ok(results.every(item => item.score >= 0.5));
});

test("catálogo não retorna coleções por uma única palavra incidental", () => {
  const results = searchCorpusCatalog("de e com");
  assert.deepEqual(results, []);
});
