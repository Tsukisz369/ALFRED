import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
const start = html.indexOf("const posicionarMenuMensagem = () => {");
const end = html.indexOf("    menuContexto.addEventListener(\"toggle\"", start);
const source = start >= 0 && end > start ? html.slice(start, end) : "";

test("menu de ações usa a viewport visual real do Safari", () => {
  assert.ok(source, "função de posicionamento não encontrada");
  assert.match(source, /window\.visualViewport/);
  assert.match(source, /viewport\.offsetLeft/);
  assert.match(source, /viewport\.offsetTop/);
  assert.match(source, /viewport\.width/);
  assert.match(source, /viewport\.height/);
});

test("menu limita largura e altura e calcula abertura acima ou abaixo", () => {
  assert.match(source, /area\.width - margem \* 2/);
  assert.match(source, /area\.height \* limite \/ 100/);
  assert.match(source, /abrirAcima/);
  assert.match(source, /area\.top \+ area\.height - altura - margem/);
  assert.match(source, /area\.left \+ area\.width - largura - margem/);
});

test("menu reposiciona com scroll, resize e teclado virtual e limpa observadores ao fechar", () => {
  const block = html.slice(start, html.indexOf("    painelAcoes.addEventListener(\"click\"", start));
  assert.match(block, /visualViewport\?\.addEventListener\("resize"/);
  assert.match(block, /visualViewport\?\.addEventListener\("scroll"/);
  assert.match(block, /visualViewport\?\.removeEventListener\("resize"/);
  assert.match(block, /visualViewport\?\.removeEventListener\("scroll"/);
  assert.match(block, /new ResizeObserver\(posicionarMenuMensagem\)/);
  assert.match(block, /_menuResizeObserver\?\.disconnect\(\)/);
});

test("histórico de mensagens persiste duração e etapas sem fabricar detalhes genéricos", () => {
  assert.match(html, /const etapasPensamento = \[\.\.\.\(elPensando\?\._thinkingTrace/);
  assert.match(html, /Provedor efetivo:/);
  assert.match(html, /estado\.mensagens\.push\(dadosMsg\)/);
  assert.doesNotMatch(html, /Etapa operacional registrada pelo Alfred/);
  assert.match(html, /provider: dados\.provider \|\| provider/);
});
