import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");

test("menu de ações mantém estilo próprio quando é movido para o body", () => {
  assert.match(html, /menu-contexto-msg-portal\{display:flex!important/);
  assert.match(html, /painelAcoes\.classList\.add\("menu-contexto-msg-portal"\)/);
  assert.match(html, /painelAcoes\.classList\.remove\("menu-contexto-msg-portal"\)/);
});

test("menu considera visualViewport, teclado virtual e mudanças de tamanho", () => {
  assert.match(html, /window\.visualViewport/);
  assert.match(html, /vv\.offsetLeft/);
  assert.match(html, /vv\.offsetTop/);
  assert.match(html, /viewport\.addEventListener\("resize", posicionarMenuMensagem\)/);
  assert.match(html, /viewport\.addEventListener\("scroll", posicionarMenuMensagem\)/);
  assert.match(html, /new ResizeObserver\(posicionarMenuMensagem\)/);
});

test("menu fecha por clique externo e Escape e restaura seu local original", () => {
  assert.match(html, /document\.addEventListener\("pointerdown", fecharMenuPorCliqueExterno, true\)/);
  assert.match(html, /document\.addEventListener\("keydown", fecharMenuPorEsc\)/);
  assert.match(html, /ancoraMenu\.parentNode\.insertBefore\(painelAcoes/);
});

test("metadados do resumo operacional são persistidos com a mensagem", () => {
  assert.match(html, /thinkingDurationMs:dadosMsg\.thinkingDurationMs/);
  assert.match(html, /thinkingTrace:dadosMsg\.thinkingTrace/);
  assert.match(html, /sources:dadosMsg\.sources/);
});
