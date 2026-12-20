import test from "node:test";
import assert from "node:assert/strict";
import { buildExecutionIdentityResponse } from "../functions/_execution-report.js";

test("responde com o provedor e modelo efetivos em vez da atribuição inventada pelo modelo", () => {
  const result = buildExecutionIdentityResponse(
    "Responda somente: TESTE ALFRED OK. Informe o provedor e o modelo utilizados.",
    "cloudflare",
    "@cf/ibm-granite/granite-4.0-h-micro"
  );
  assert.deepEqual(result, {
    text: "TESTE ALFRED OK. Provedor: Cloudflare Workers AI. Modelo: @cf/ibm-granite/granite-4.0-h-micro.",
    provider: "cloudflare",
    providerName: "Cloudflare Workers AI",
    model: "@cf/ibm-granite/granite-4.0-h-micro",
    authoritative: true,
  });
});

test("não substitui respostas comuns que mencionem provedores ou modelos", () => {
  assert.equal(
    buildExecutionIdentityResponse("Explique a diferença entre provedores e modelos de IA.", "cloudflare", "granite"),
    null
  );
});

test("não intercepta perguntas sobre o catálogo ou arquitetura geral", () => {
  assert.equal(
    buildExecutionIdentityResponse("Quais provedores o Alfred suporta e quais modelos estão disponíveis?", "cloudflare", "granite"),
    null
  );
});

test("trata a ordem modelo/provedor e mantém o nome original do modelo", () => {
  const result = buildExecutionIdentityResponse(
    "Diga o modelo e o provedor usados nesta resposta.",
    "openrouter",
    "openai/gpt-4.1-mini"
  );
  assert.equal(result.text, "Provedor: OpenRouter. Modelo: openai/gpt-4.1-mini.");
});

test("não inventa um nome de provedor nem um modelo quando os dados não são informados", () => {
  const result = buildExecutionIdentityResponse(
    "Informe o provedor e o modelo utilizados.",
    "",
    ""
  );
  assert.equal(result.text, "Provedor: não identificado. Modelo: não informado.");
});

test("endpoint de chat calcula a identificação a partir do despacho real no servidor", async () => {
  const { readFile } = await import("node:fs/promises");
  const api = await readFile(new URL("../functions/api/chat.js", import.meta.url), "utf8");
  assert.match(api, /buildExecutionIdentityResponse\(lastUserMessage, provider, effectiveModel\)/);
  assert.match(api, /text: executionIdentity\?\.text \|\| result\.text/);
  assert.match(api, /model: effectiveModel/);
  assert.match(api, /provider,/);
});

test("perguntas sobre provedor e modelo efetivos ignoram caches e usam metadados do servidor no frontend", async () => {
  const { readFile } = await import("node:fs/promises");
  const ui = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.ok(ui.includes("function pedeIdentidadeExecucao(texto)"));
  assert.ok(ui.includes("|| pedeIdentidadeExecucao(texto);"));
  assert.ok(ui.includes("const exigeFerramenta = exigeExecucaoFerramenta(texto);"));
  assert.ok(ui.includes("const cacheElegivel = !mensagemTrivial && !imagem && !exigeFerramenta"));
  assert.ok(ui.includes("const pedidoIdentidadeExecucao = pedeIdentidadeExecucao(perguntaAtual);"));
  assert.ok(ui.includes("const metadadosExecucao = dados.execution || {};"));
  assert.ok(ui.includes("dados.provider || provider"));
  assert.ok(ui.includes("dados.model || model"));
  assert.ok(ui.includes("!pedidoIdentidadeExecucao && parte < 3"));
  assert.ok(ui.includes("!pedeIdentidadeExecucao(texto) && ![\"imagem\",\"github\",\"conselho\",\"busca\",\"navegador\"]"));
});
