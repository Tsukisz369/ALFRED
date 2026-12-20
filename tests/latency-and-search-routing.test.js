import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ferramentasDisponiveis } from "../functions/api/chat.js";

const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
const backend = await readFile(new URL("../functions/api/chat.js", import.meta.url), "utf8");

test("pesquisa previamente executada remove web_search do conjunto de ferramentas do modelo", () => {
  assert.ok(ferramentasDisponiveis({}).some(tool => tool.name === "web_search"));
  const semBuscaDuplicada = ferramentasDisponiveis({ CONTEXT7_API_KEY: "test" }, { disableWebSearch: true });
  assert.equal(semBuscaDuplicada.some(tool => tool.name === "web_search"), false);
  assert.ok(semBuscaDuplicada.some(tool => tool.name === "github_review_pr"));
  assert.ok(semBuscaDuplicada.some(tool => tool.name === "context7_query_docs"));
});

test("roteamento limita a cascata por orçamento de tempo sem descartar provedores elegíveis e preserva alternativas após falhas transitórias", () => {
  assert.match(html, /const MAX_PROVIDER_ATTEMPTS = 7/);
  assert.match(html, /if \(tentados\.size >= MAX_PROVIDER_ATTEMPTS\)/);
  assert.match(html, /const PROVIDER_CHAIN_BUDGET_MS = 40000/);
  assert.match(html, /const deadlineAt = Number\.isFinite\(opcoes\.deadlineAt\)/);
  assert.match(html, /deadlineAt - Date\.now\(\)/);
  assert.match(html, /return chamarBackend\(mensagens, proximoModelo, contextoBusca, \{ permitirFallback, tentados, fallbackOrder, onStage, deadlineAt, cognitiveProfile: opcoes\.cognitiveProfile \}\)/);
  assert.doesNotMatch(html, /status === "erro"\) motivo = "falha recente/);
  assert.doesNotMatch(html, /falhaEspecificaDoModeloGroq/);
  assert.match(html, /fallbackOrder:\[\.\.\.new Set\(\["cloudflare", "gemini", "groq", "cohere"/);
});

test("timeouts de provedor não permitem uma única tentativa bloquear o chat por 45–90 segundos", () => {
  assert.match(html, /provider === "antigravity" \? 15000 : provider === "openrouter" && model === "amazon\/ergo-1\.0" \? 65000 : 18000/);
  assert.match(backend, /AbortSignal\.timeout\(20000\)/);
  assert.match(backend, /AbortSignal\.timeout\(18000\)/);
  assert.doesNotMatch(html, /AbortSignal\.timeout\(provider === "gemini" \? 90000/);
});

test("resultados acadêmicos previamente anexados não acionam nova pesquisa do modelo", () => {
  assert.match(backend, /const pesquisaJaTemResultados = pedidoPesquisaAcademica \|\| \/RESULTADOS REAIS DA PESQUISA\//);
  assert.match(backend, /disableWebSearch: pesquisaJaTemResultados/);
  assert.match(backend, /ferramentasDisponiveis\(env, \{ disableWebSearch: pesquisaJaTemResultados \}\)/);
});
