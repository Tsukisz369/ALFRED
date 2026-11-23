import test from "node:test";
import assert from "node:assert/strict";
import { resumirResultadoFerramenta } from "../functions/_tool-audit.js";

test("web search audit preserves result count, titles and failed engines", () => {
  const summary = resumirResultadoFerramenta("web_search", {
    results: [{ title: "UNEB abre edital", url: "https://example.org/edital" }],
    researchSources: [{ name: "Crossref", configured: true, ok: false }],
  }, { query: "UNEB iniciativas acadêmicas" });
  });
  assert.match(summary, /Consulta: UNEB iniciativas acadêmicas/);
  assert.match(summary, /1 resultado/);
  assert.match(summary, /UNEB abre edital/);
  assert.match(summary, /Crossref/);
});

test("QA audit distinguishes an unimported dataset from a search with no matches", () => {
  const summary = resumirResultadoFerramenta("qa_dataset_search", {
    resultCount: 0,
    examples: [],
    datasetStatus: { loaded: false, counts: {}, message: "A tabela existe, mas nenhum registro foi importado." },
  });
  assert.match(summary, /nenhum registro foi importado/i);
  assert.match(summary, /Registros por dataset: nenhum/);
});

test("Context7 audit exposes the resolved library ID and retrieved documentation snippets", () => {
  const summary = resumirResultadoFerramenta("context7_query_docs", {
    libraryId: "/facebook/react",
    version: "19.0.0",
    codeSnippets: [{ title: "useEffect", code: "useEffect(() => {}, []);" }],
    infoSnippets: [{ title: "Synchronizing with Effects", content: "Effects synchronize a component with an external system." }],
  });
  assert.match(summary, /\/facebook\/react/);
  assert.match(summary, /Synchronizing with Effects/);
  assert.match(summary, /Trechos de código: 1/);
});

test("catalog audit returns collection identifiers and source titles", () => {
  const summary = resumirResultadoFerramenta("library_catalog_search", {
    collections: [{ id: "marx-engels", label: "Karl Marx e Friedrich Engels", sources: [{ title: "Marxists Internet Archive" }] }],
  });
  assert.match(summary, /marx-engels/);
  assert.match(summary, /Marxists Internet Archive/);
});
