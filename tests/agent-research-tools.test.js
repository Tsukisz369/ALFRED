import test from "node:test";
import assert from "node:assert/strict";
import { executarFerramentaAlfred } from "../functions/api/assistant-tools.js";

const context = { request: new Request("https://alfred.kimpierre.com.br/api/chat"), env: {} };

test("rejeita pesquisa de dataset sem pergunta útil", async () => {
  await assert.rejects(
    () => executarFerramentaAlfred("qa_dataset_search", { query: "  " }, context),
    /pergunta para pesquisar/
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


test("loop OpenAI-compatible executa ferramenta, devolve o resultado ao modelo e sintetiza", async () => {
  const { callOpenAICompatible } = await import("../functions/api/chat.js");
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(String(input));
    if (url.hostname === "api.openrouter.test") {
      const body = JSON.parse(init.body);
      requests.push(body);
      if (requests.length === 1) {
        return Response.json({
          choices: [{ message: { role: "assistant", tool_calls: [{
            id: "call-qa-1", type: "function",
            function: { name: "qa_dataset_search", arguments: JSON.stringify({ query: "Dom Casmurro", language: "pt" }) }
          }] }, finish_reason: "tool_calls" }],
          usage: { total_tokens: 12 }
        });
      }
      return Response.json({
        choices: [{ message: { role: "assistant", content: "A resposta encontrada foi Machado de Assis." }, finish_reason: "stop" }],
        usage: { total_tokens: 20 }
      });
    }
    if (url.hostname === "datasets-server.huggingface.co" && url.pathname === "/splits") {
      const dataset = url.searchParams.get("dataset");
      return Response.json({ splits: [{ config: dataset === "apple/mkqa" ? "pt" : "nq_open", split: "train" }] });
    }
    if (url.hostname === "datasets-server.huggingface.co" && url.pathname === "/search") {
      const dataset = url.searchParams.get("dataset");
      return Response.json({ rows: [{ row: dataset === "apple/mkqa"
        ? { queries: { pt: "Quem escreveu Dom Casmurro?" }, answers: { pt: ["Machado de Assis"] } }
        : { question: "Who wrote Dom Casmurro?", answer: ["Machado de Assis"] }
      }] });
    }
    throw new Error("Requisição inesperada: " + url.href);
  };
  try {
    const result = await callOpenAICompatible(
      "OpenRouter", "https://api.openrouter.test/chat/completions", "token",
      "test-model", [{ role: "user", content: "Quem escreveu Dom Casmurro?" }],
      "Você é Alfred.", 500, context
    );
    assert.match(result.text, /Machado de Assis/);
    assert.deepEqual(result.toolCalls, [{ name: "qa_dataset_search", ok: true }]);
    assert.equal(requests.length, 2);
    assert.equal(requests[0].tool_choice, "auto");
    assert.ok(requests[1].messages.some(message => message.role === "tool" && message.tool_call_id === "call-qa-1"));
    assert.ok(requests[1].messages.some(message => message.role === "tool" && message.content.includes("Machado de Assis")));
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("provedor sem suporte a ferramentas recebe fallback sem function calling", async () => {
  const { callOpenAICompatible } = await import("../functions/api/chat.js");
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (_input, init = {}) => {
    const body = JSON.parse(init.body);
    requests.push(body);
    if (requests.length === 1) return Response.json({ error: { message: "tools unsupported" } }, { status: 400 });
    return Response.json({ choices: [{ message: { role: "assistant", content: "Resposta sem ferramentas." }, finish_reason: "stop" }] });
  };
  try {
    const result = await callOpenAICompatible(
      "OpenRouter", "https://api.openrouter.test/chat/completions", "token",
      "legacy-model", [{ role: "user", content: "Olá" }], "Persona", 300, context
    );
    assert.equal(result.text, "Resposta sem ferramentas.");
    assert.equal(requests.length, 2);
    assert.ok(Array.isArray(requests[0].tools));
    assert.equal(requests[1].tools, undefined);
    assert.deepEqual(result.toolCalls, []);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
