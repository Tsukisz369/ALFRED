import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
const menu = html.slice(html.indexOf('<details class="menu-compacto menu-ferramentas'), html.indexOf("</details>", html.indexOf('<details class="menu-compacto menu-ferramentas')));

test("compositor recalcula altura em cada edição e oferece altura ampliada ao maximizar", () => {
  assert.match(html, /function redimensionarTextarea\(\)/);
  assert.match(html, /ta\.style\.height = "auto"/);
  assert.match(html, /const alturaConteudo = Math\.max\(ta\.scrollHeight, 28\)/);
  assert.match(html, /ta\.style\.height = Math\.ceil\(alturaFinal\) \+ "px"/);
  assert.match(html, /function alternarMaximizacaoComposer\(\)/);
  assert.match(html, /composer\.classList\.toggle\("composer-maximizado"\)/);
  assert.match(html, /Math\.max\(220, Math\.min\(560, viewport \* 0\.62\)\)/);
  assert.match(html, /addEventListener\("input", redimensionarTextarea\)/);
  assert.match(html, /addEventListener\("click", alternarMaximizacaoComposer\)/);
});

test("menu de ferramentas mantém câmera, arquivo e GitHub e oculta as cinco opções solicitadas", () => {
  assert.match(menu, /id="btn-camera"/);
  assert.match(menu, /id="btn-arquivo"/);
  assert.match(menu, /data-modo="github"/);
  assert.doesNotMatch(menu, /data-modo="busca"/);
  assert.doesNotMatch(menu, /data-modo="navegador"/);
  assert.doesNotMatch(menu, /data-modo="imagem"/);
  assert.doesNotMatch(menu, /data-modo="estudo"/);
  assert.doesNotMatch(menu, /data-modo="dados"/);
});

test("recursos de envio, voz, câmera visível e seleção de modelo continuam presentes", () => {
  assert.match(html, /id="btn-enviar"/);
  assert.match(html, /id="btn-microfone"/);
  assert.match(html, /id="btn-camera-visivel"/);
  assert.match(html, /id="menu-modelos"/);
});
