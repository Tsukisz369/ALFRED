import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
const theme = await readFile(new URL("../public/theme.css", import.meta.url), "utf8");
const menuStart = html.indexOf('<details class="menu-compacto menu-ferramentas');
const menu = html.slice(menuStart, html.indexOf("</details>", menuStart));

test("campo de mensagem cresce pelo scrollHeight e mantém limite rolável", () => {
  assert.match(html, /id="composer-textarea-wrap"/);
  assert.match(html, /function redimensionarTextarea\(\)/);
  assert.match(html, /ta\.style\.height="auto"/);
  assert.match(html, /Math\.min\(Math\.max\(28,ta\.scrollHeight\),limit\)/);
  assert.match(html, /ta\.style\.overflowY=ta\.scrollHeight>limit\+1\?"auto":"hidden"/);
  assert.doesNotMatch(html, /composer-textarea-wrap::after/);
  assert.doesNotMatch(html, /data-replicated-value/);
});

test("menu + mantém câmera, arquivo e GitHub", () => {
  assert.match(menu, /id="btn-camera"/);
  assert.match(menu, /id="btn-arquivo"/);
  assert.match(menu, /data-modo="github"/);
});

test("câmera aparece somente dentro do menu + e controles redundantes foram removidos", () => {
  assert.equal((html.match(/id="btn-camera"/g) || []).length, 1);
  assert.doesNotMatch(html, /btn-camera-visivel/);
  assert.doesNotMatch(html, /btn-expandir-composer/);
  assert.doesNotMatch(html, /composer-maximizado/);
});

test("barra de ações mantém apenas adicionar, modelo, voz e enviar", () => {
  assert.match(html, /id="btn-enviar"/);
  assert.match(html, /id="btn-microfone"/);
  assert.match(html, /id="menu-modelos"/);
  assert.match(theme, /justify-content:flex-start; gap:7px/);
  assert.doesNotMatch(theme, /justify-content:space-between; gap:3px/);
});

test("campo usa fonte de 16px e limite compacto no iPhone", () => {
  assert.match(theme, /max-height:88px/);
  assert.match(theme, /font-size:16px/);
});
