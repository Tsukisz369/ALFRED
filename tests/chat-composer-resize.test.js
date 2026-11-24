import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
const theme = await readFile(new URL("../public/theme.css", import.meta.url), "utf8");

test("campo de mensagem cresce pelo espelho CSS Grid e rola somente após o limite", () => {
  assert.match(html, /id="composer-textarea-wrap"/);
  assert.match(html, /composer-textarea-wrap::after/);
  assert.match(html, /content:attr\(data-replicated-value\)/);
  assert.match(html, /grid-template-rows:minmax\(28px,auto\)/);
  assert.match(html, /white-space:pre-wrap/);
  assert.match(html, /overflow-wrap:anywhere/);
  assert.match(html, /max-height:min\(240px,35dvh\)/);
  assert.match(html, /max-height:128px/);
  assert.doesNotMatch(html, /ta\.style\.height\s*=/);
});

test("maximizar e restaurar expande a própria caixa de escrita sem substituir controles", () => {
  assert.match(html, /id="btn-expandir-composer"/);
  assert.match(html, /function alternarMaximizacaoComposer\(\)/);
  assert.match(html, /window\.AlfredComposer\.toggle\(composer, botao, ta\)/);
  assert.match(html, /#composer\.composer-maximizado \.composer-textarea-wrap/);
  assert.match(html, /min-height:min\(42dvh,420px\)/);
  assert.match(html, /max-height:min\(62dvh,560px\)/);
  assert.match(html, /id="btn-enviar"/);
  assert.match(html, /id="btn-microfone"/);
  assert.match(html, /id="btn-camera-visivel"/);
  assert.match(html, /id="btn-arquivo"/);
  assert.match(html, /addEventListener\("input", redimensionarTextarea\)/);
  assert.match(html, /addEventListener\("click", alternarMaximizacaoComposer\)/);
});


test("iPhone mantém campo compacto e mensagens roláveis dentro da viewport", () => {
  assert.match(theme, /Correções móveis de viewport/);
  assert.match(theme, /\.mensagens \{[^}]*min-height:0/);
  assert.match(theme, /overflow-y:auto/);
  assert.match(theme, /max-height:88px/);
  assert.match(theme, /safe-area-inset-bottom/);
  assert.match(theme, /height:var\(--altura-visual,100dvh\)/);
});
