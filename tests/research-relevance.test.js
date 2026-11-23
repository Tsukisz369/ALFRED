import test from "node:test";
import assert from "node:assert/strict";
import { rankResearchResult } from "../functions/api/search.js";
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
});

test("catálogo humanístico não retorna coleções por uma única palavra incidental", () => {
  const results = searchCorpusCatalog("Marx Engels materialismo histórico");
  assert.ok(results.some(item => item.id === "marx-engels"));
  assert.ok(results.every(item => item.score >= 0.5));
});
