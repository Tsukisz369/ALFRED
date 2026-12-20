import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
const backend = html.slice(html.indexOf("async function chamarBackend"), html.indexOf("function sanitizarPromptMarkdown"));
const api = await readFile(new URL("../functions/api/chat.js", import.meta.url), "utf8");

test("atividade identifica o modelo selecionado e o provedor realmente usado", () => {
  assert.match(html, /Provedor selecionado:/);
  assert.match(backend, /provider: dados\.provider \|\| provider/);
  assert.match(html, /Provedor efetivo:/);
  assert.match(html, /provider: provedorFinal/);
});

test("linha do tempo registra chamadas, respostas, falhas e fallbacks reais", () => {
  assert.match(backend, /Enviando contexto ao provedor/);
  assert.match(backend, /Tentativa bem-sucedida/);
  assert.match(backend, /Tentativa bem-sucedida/);
  assert.match(backend, /Tentativa malsucedida/);
  assert.match(backend, /Modelo indisponível/);
  assert.match(backend, /Provedor alternativo/);
  assert.match(backend, /onStage/);
});

test("linha do tempo não fabrica uma descrição genérica para cada etapa", () => {
  assert.doesNotMatch(html, /Etapa operacional registrada pelo Alfred/);
  assert.match(html, /host\._thinkingTrace\.push\(/);
  assert.doesNotMatch(html, /el\._thinkingTrace\.push\(\{ title:String\(texto\)/);
  assert.match(html, /thinkingTrace: etapasPensamento/);
});

test("duração e etapas reais permanecem na conversa salva e são reexibidas", () => {
  assert.match(html, /thinkingDurationMs:dadosMsg\.thinkingDurationMs/);
  assert.match(html, /thinkingTrace:dadosMsg\.thinkingTrace/);
  assert.match(html, /estado\.mensagens\.push\(\{[\s\S]{0,220}provider:provedorFinal/);
  assert.match(html, /msg\.thinkingTrace/);
});


test("a linha do tempo recebe auditoria real do backend e mostra detalhes de falha", () => {
  const fnStart = html.indexOf("async function chamarBackend");
  const auditStart = html.indexOf("const registrarAuditoriaDoServidor", fnStart);
  assert.ok(fnStart >= 0 && auditStart > fnStart, "auditoria deve ficar dentro do escopo do roteador");
  assert.match(backend, /registrarAuditoriaDoServidor\(payloadErro\)/);
  assert.match(backend, /registrarAuditoriaDoServidor\(dados\)/);
  assert.match(html, /corpo\?\.detail/);
  assert.match(html, /diagnosticId/);
  assert.match(api, /audit: \{[\s\S]*datasets: requestAudit\.datasets/);
  assert.match(api, /phase: requestAudit\.phase/);
});

test("continuação de resposta não referencia o indicador fora do escopo", () => {
  assert.match(backend, /onStage\(\{ title:"Continuando resposta"/);
  assert.doesNotMatch(backend, /\belPensando\b/);
});
