import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ferramentasDisponiveis, reservarCotaGroq } from "../functions/api/chat.js";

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
  assert.match(html, /const PROVIDER_CHAIN_BUDGET_MS = 60000/);
  assert.match(html, /const deadlineAt = Number\.isFinite\(opcoes\.deadlineAt\)/);
  assert.match(html, /deadlineAt - Date\.now\(\)/);
  assert.match(html, /return chamarBackend\(mensagens, proximoModelo, contextoBusca, \{ permitirFallback, tentados, fallbackOrder, onStage, deadlineAt, cognitiveProfile: opcoes\.cognitiveProfile[\s\S]*highComplexity: opcoes\.highComplexity \}\)/);
  assert.doesNotMatch(html, /status === "erro"\) motivo = "falha recente/);
  assert.doesNotMatch(html, /falhaEspecificaDoModeloGroq/);
  assert.match(html, /alta: \[\["gemini", "gemini-flash"\], \["groq", "groq-mistral"\], \["cohere", "cohere-r7b"\], \["cloudflare", "cloudflare-gptoss20b"\]\]/);
});

test("timeouts de provedor não permitem uma única tentativa bloquear o chat por 45–90 segundos", () => {
  assert.match(html, /tentativaInicialProfunda \? 25000 : provider === "gemini" \? 12000/);
  assert.match(backend, /AbortSignal\.timeout\(20000\)/);
  assert.match(backend, /AbortSignal\.timeout\(18000\)/);
  assert.doesNotMatch(html, /AbortSignal\.timeout\(provider === "gemini" \? 90000/);
});

test("resultados acadêmicos previamente anexados não acionam nova pesquisa do modelo", () => {
  assert.match(backend, /const pesquisaJaTemResultados = pedidoPesquisaAcademica \|\| \/RESULTADOS REAIS DA PESQUISA\//);
  assert.match(backend, /disableWebSearch: pesquisaJaTemResultados/);
  assert.match(backend, /ferramentasDisponiveis\(env, \{ disableWebSearch: pesquisaJaTemResultados \}\)/);
});


test("auto de alta complexidade evita OpenRouter pago e tenta Gemini, Groq e Cohere antes de Cloudflare", () => {
  const start = html.indexOf("function planoModelosAutomatico");
  const end = html.indexOf("function selecionarModelo", start);
  const planner = html.slice(start, end);
  assert.match(planner, /alta: \[\["gemini", "gemini-flash"\], \["groq", "groq-mistral"\], \["cohere", "cohere-r7b"\], \["cloudflare", "cloudflare-gptoss20b"\]\]/);
  assert.doesNotMatch(planner, /\[\["openrouter", "openrouter-ergo"\]/);
  assert.match(html, /if \(provider === "openrouter" && modelos\["openrouter-free"\]\) return "openrouter-free"/);
  assert.match(html, /r\.status === 429 \|\| r\.status === 402/);
});

test("tentativa individual tem timeout curto e timeout não dispara repetição JSON", () => {
  assert.match(html, /const PROVIDER_CHAIN_BUDGET_MS = 60000/);
  assert.match(html, /networkError\?\.name === "TimeoutError" \|\| networkError\?\.name === "AbortError"\) throw networkError/);
  assert.match(html, /streamError\?\.name === "TimeoutError" \|\| streamError\?\.name === "AbortError"\) throw streamError/);
});


test("a tentativa inicial Gemini recebe até 25 s somente em alta complexidade", () => {
  assert.match(html, /initialAttempt: true/);
  assert.match(html, /highComplexity: infoModelo\.nivelComplexidade === "alta"/);
  assert.match(html, /const timeoutClienteMs = tentativaInicialProfunda \\? 25000/);
  assert.match(html, /const tentativaInicialProfunda = Boolean\(opcoes\.initialAttempt && opcoes\.highComplexity && provider === "gemini"\)/);
});

test("HTTP 413 do preflight Groq TPM aciona failover, não erro terminal", async () => {
  const auth = await readFile(new URL("../functions/_auth.js", import.meta.url), "utf8");
  assert.match(backend, /const upstreamCode = status === 413[\s\S]*"GROQ_TPM_BUDGET"/);
  assert.match(backend, /retryable: true/);
  assert.match(html, /r\.status === 413 && payloadErro\?\.upstreamCode === "GROQ_TPM_BUDGET"/);
  assert.match(html, /erroHttp\.retryable = payloadErro\?\.retryable === true/);
  assert.match(auth, /"Retry-After": String\(retryAfter\)/);
  assert.match(auth, /X-RateLimit-Remaining/);
});


test("rate limiter has differentiated budgets for fast, standard and deep chat routes", async () => {
  const auth = await readFile(new URL("../functions/_auth.js", import.meta.url), "utf8");
  const chat = await readFile(new URL("../functions/api/chat.js", import.meta.url), "utf8");
  assert.match(auth, /fast: \{ limit: 90, windowSeconds: 60 \}/);
  assert.match(auth, /standard: \{ limit: 45, windowSeconds: 60 \}/);
  assert.match(auth, /deep: \{ limit: 20, windowSeconds: 60 \}/);
  assert.match(auth, /research: \{ limit: 12, windowSeconds: 60 \}/);
  assert.match(auth, /export async function checkSharedRateLimit/);
  assert.match(chat, /checkSharedRateLimit\(/);
  assert.match(chat, /rateProfileName/);
});

test("session cleanup is scoped to an expired presented token and logout revokes it", async () => {
  const auth = await readFile(new URL("../functions/_auth.js", import.meta.url), "utf8");
  const logout = await readFile(new URL("../functions/api/auth/logout.js", import.meta.url), "utf8");
  assert.match(auth, /DELETE FROM sessions WHERE token_hash = \? AND expires_at <= \?/);
  assert.match(auth, /export async function revokeSession/);
  assert.match(logout, /await revokeSession\(request, env\)/);
  assert.match(auth, /export async function requireAdmin/);
});

test("profile treatment, temporal greeting and identity cache invariants remain present", async () => {
  const identity = await readFile(new URL("../functions/_identity-core.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  const chat = await readFile(new URL("../functions/api/chat.js", import.meta.url), "utf8");
  assert.match(identity, /export function buildUserProfilePromptBlock/);
  assert.match(identity, /export function enforceProfileTreatment/);
  assert.match(identity, /export function getLocalGreeting/);
  assert.match(html, /--bg-0:\s*#000000/);
  assert.match(chat, /Pergunta de identidade pessoal: MKQA não é pertinente/);
});


test("shared route limits include Retry-After and profile budgets", async () => {
  const auth = await readFile(new URL("../functions/_auth.js", import.meta.url), "utf8");
  const chat = await readFile(new URL("../functions/api/chat.js", import.meta.url), "utf8");
  assert.match(auth, /fast: \{ limit: 90, windowSeconds: 60 \}/);
  assert.match(auth, /standard: \{ limit: 45, windowSeconds: 60 \}/);
  assert.match(auth, /deep: \{ limit: 20, windowSeconds: 60 \}/);
  assert.match(auth, /checkSharedRateLimit/);
  assert.match(auth, /"Retry-After": String\(retryAfter\)/);
  assert.match(chat, /rateProfileName/);
  assert.match(chat, /routeLocalRate\.headers/);
  assert.match(chat, /sharedRate\.headers/);
});

test("auth keeps explicit session revocation and does not grant admin via profile fields", async () => {
  const auth = await readFile(new URL("../functions/_auth.js", import.meta.url), "utf8");
  const logout = await readFile(new URL("../functions/api/auth/logout.js", import.meta.url), "utf8");
  assert.match(auth, /export async function revokeSession/);
  assert.match(auth, /export async function requireAdmin/);
  assert.match(auth, /export async function requireOwner/);
  assert.match(auth, /SELECT role FROM users WHERE id = \?/);
  assert.match(logout, /await revokeSession\(request, env\)/);
});

test("profile identity, Bahia greeting and all-black design safeguards remain", async () => {
  const identity = await readFile(new URL("../functions/_identity-core.js", import.meta.url), "utf8");
  const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  const chat = await readFile(new URL("../functions/api/chat.js", import.meta.url), "utf8");
  assert.match(identity, /export function buildUserProfilePromptBlock/);
  assert.match(identity, /export function enforceProfileTreatment/);
  assert.match(identity, /export function getLocalGreeting/);
  assert.match(identity, /America\/Bahia/);
  assert.match(html, /--bg-0:\s*#000000/);
  assert.match(chat, /Pergunta de identidade pessoal: MKQA não é pertinente/);
  assert.match(chat, /SELECT display_name, gender_identity, treatment/);
});


test("Groq refuses prompts above the 6000-token input budget before using D1", async () => {
  const result = await reservarCotaGroq(
    null,
    "openai/gpt-oss-20b",
    [{ role: "user", content: "x".repeat(24004) }],
    128,
    "",
    Date.now(),
    false,
  );
  assert.equal(result.ok, false);
  assert.equal(result.status, 413);
  assert.equal(result.code, "GROQ_TPM_BUDGET");
  assert.match(result.error, /6\.000 tokens de entrada/);
});

test("provider feedback explains timeout, HTTP 429, credits and Groq context budget", async () => {
  const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(html, /err\?\.upstreamCode === "GROQ_TPM_BUDGET"/);
  assert.match(html, /limite temporário do provedor atingido/i);
  assert.match(html, /saldo\/créditos insuficientes/i);
  assert.match(html, /tentativa excedeu o prazo configurado/i);
});
