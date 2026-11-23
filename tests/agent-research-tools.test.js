import test from "node:test";
import assert from "node:assert/strict";
import { executarFerramentaAlfred } from "../functions/api/assistant-tools.js";

const context = { request: new Request("https://alfred.kimpierre.com.br/api/chat"), env: {} };

test("rejeita pesquisa de dataset sem pergunta útil", async () => {
  await assert.rejects(
    () => executarFerramentaAlfred("qa_dataset_search", { query: "  " }, context),
    /pelo menos três caracteres/
  );
});

test("consulta MKQA e Natural Questions e preserva proveniência e licença", async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async input => {
    const url = new URL(String(input));
    requests.push(url);
    if (url.pathname === "/splits") {
      const dataset = url.searchParams.get("dataset");
      return Response.json({
        splits: [{ config: dataset === "apple/mkqa" ? "pt" : "nq_open", split: "train" }]
      });
    }
    if (url.pathname === "/search") {
      const dataset = url.searchParams.get("dataset");
      return Response.json({
        num_rows_total: 1,
        rows: [{ row: dataset === "apple/mkqa"
          ? { example_id: 123, queries: { pt: "Quem escreveu Dom Casmurro?" }, answers: { pt: ["Machado de Assis"] } }
          : { question: "Who wrote Dom Casmurro?", answer: ["Machado de Assis"] }
        }]
      });
    }
    throw new Error("Endpoint inesperado: " + url.pathname);
  };
  try {
    const result = await executarFerramentaAlfred("qa_dataset_search", {
      query: "Dom Casmurro", language: "pt"
    }, context);
    assert.equal(result.results.length, 2);
    assert.equal(result.results[0].dataset, "apple/mkqa");
    assert.equal(result.results[0].license, "CC-BY-3.0");
    assert.equal(result.results[0].results[0].answer, "Machado de Assis");
    assert.equal(result.results[1].dataset, "google-research-datasets/natural-questions");
    assert.equal(result.results[1].license, "CC-BY-SA-3.0");
    assert.equal(result.results[1].results[0].answer, "Machado de Assis");
    assert.equal(requests.filter(url => url.pathname === "/search").length, 2);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("retorna erro isolado quando um dataset não possui índice de pesquisa", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async input => {
    const url = new URL(String(input));
    if (url.pathname === "/splits") return Response.json({ error: "Dataset Viewer indisponível" }, { status: 404 });
    throw new Error("A pesquisa não deveria continuar.");
  };
  try {
    const result = await executarFerramentaAlfred("qa_dataset_search", { query: "história" }, context);
    assert.equal(result.results.length, 2);
    assert.match(result.results[0].error, /Dataset Viewer indisponível/);
    assert.match(result.results[1].error, /Dataset Viewer indisponível/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
