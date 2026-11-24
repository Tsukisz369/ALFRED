import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");

test("chat apresenta linha do tempo operacional sem expor pensamentos privados", () => {
  assert.match(html, /class="atividade-raciocinio"/);
  assert.match(html, /Eventos operacionais observados nesta solicitação/);
  assert.match(html, /Não representam pensamentos internos do modelo/);
  assert.match(html, /function registrarEtapaAtividade/);
  assert.match(html, /onStage: etapa =>/);
  assert.match(html, /registrarDuracaoAtividade\(elPensando\)/);
});

test("linha do tempo registra seleção, contexto, resposta e falhas", () => {
  for (const title of ["Roteamento inicial", "Contexto e fontes", "Resposta preparada", "Falha no processamento"]) {
    assert.ok(html.includes(title), "etapa ausente: " + title);
  }
});


test("contador final da linha do tempo acompanha todas as etapas persistidas", () => {
  assert.match(html, /painelFinal\.dataset\.count = String\(etapasPensamento\.length\)/);
  assert.match(html, /etapasPensamento\.push\(\{ title:"Resposta entregue"/);
});

test("timeline uses one final event array for both rows and displayed count", () => {
  assert.match(html, /listaFinal\.replaceChildren\(\)/);
  assert.match(html, /host\._thinkingTrace\.push\(/);
  assert.match(html, /painelFinal\.dataset\.count = String\(etapasPensamento\.length\)/);
  assert.match(html, /el\._thinkingTrace = \[\]/);
});

test("tool audit exposes summaries and does not truncate the first four calls", () => {
  assert.match(html, /dados\.toolCalls\.slice\(0, 12\)/);
  assert.match(html, /ferramenta\.summary/);
});
