import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");

test("campo de mensagem cresce com o conteúdo e passa a rolar após o limite", () => {
  assert.match(html, /function redimensionarTextarea\(\)/);
  assert.match(html, /ta\.style\.height = "0px"/);
  assert.match(html, /Math\.min\(240, Math\.max\(120, alturaViewport \* 0\.35\)\)/);
  assert.match(html, /ta\.style\.overflowY = alturaConteudo > limite \? "auto" : "hidden"/);
  assert.match(html, /\.input-chat\{width:100%;min-height:28px;max-height:none/);
});

test("campo de mensagem pode ser maximizado e restaurado sem substituir os controles existentes", () => {
  assert.match(html, /id="btn-expandir-composer"/);
  assert.match(html, /function alternarMaximizacaoComposer\(\)/);
  assert.match(html, /composer\.classList\.toggle\("composer-maximizado"\)/);
  assert.match(html, /#composer\.composer-maximizado \.input-chat/);
  assert.match(html, /id="btn-enviar"/);
  assert.match(html, /id="btn-microfone"/);
  assert.match(html, /id="btn-camera-visivel"/);
  assert.match(html, /id="btn-arquivo"/);
  assert.match(html, /addEventListener\("input", redimensionarTextarea\)/);
  assert.match(html, /addEventListener\("click", alternarMaximizacaoComposer\)/);
});
