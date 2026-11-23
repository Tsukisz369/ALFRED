import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
const backend = html.slice(html.indexOf("async function chamarBackend"), html.indexOf("function sanitizarPromptMarkdown"));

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
  assert.match(backend, /erroHttp\.upstreamStatus = r\.status/);
  assert.match(backend, /Provedor alternativo/);
  assert.match(backend, /onStage/);
});

test("linha do tempo não fabrica uma descrição genérica para cada etapa", () => {
  assert.doesNotMatch(html, /Etapa operacional registrada pelo Alfred/);
  assert.match(html, /host\._thinkingTrace\.push\(\{ title:String\(titulo\)\.slice\(0,180\)/);
  assert.doesNotMatch(html, /el\._thinkingTrace\.push\(\{ title:String\(texto\)/);
  assert.match(html, /listaFinal\.replaceChildren\(\)/);
});

test("duração e etapas reais permanecem na conversa salva e são reexibidas", () => {
  assert.match(html, /thinkingDurationMs:dadosMsg\.thinkingDurationMs/);
  assert.match(html, /thinkingTrace:dadosMsg\.thinkingTrace/);
  assert.match(html, /estado\.mensagens\.push\(\{[\s\S]{0,220}provider:provedorFinal/);
  assert.match(html, /msg\.thinkingTrace/);
});
