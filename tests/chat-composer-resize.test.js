import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
const theme = await readFile(new URL("../public/theme.css", import.meta.url), "utf8");

test("campo de mensagem cresce por altura real do texto e rola após o limite", () => {
  assert.match(html, /id="composer-textarea-wrap"/);
  assert.match(html, /ta\.style\.height="auto"/);
  assert.match(html, /ta\.scrollHeight/);
  assert.match(html, /ta\.style\.overflowY/);
  assert.match(theme, /max-height:88px/);
  assert.doesNotMatch(html, /composer-textarea-wrap::after/);
});

test("controles redundantes e expansão automática do compositor não existem", () => {
  assert.doesNotMatch(html, /btn-expandir-composer/);
  assert.doesNotMatch(html, /btn-camera-visivel/);
  assert.doesNotMatch(html, /composer-maximizado/);
  assert.match(html, /id="btn-camera"/);
  assert.match(html, /id="btn-arquivo"/);
  assert.match(html, /id="btn-microfone"/);
  assert.match(html, /id="btn-enviar"/);
});

test("layout PWA não fixa o app no viewport e mantém controles agrupados", () => {
  assert.match(theme, /#app \{ position:relative; inset:auto/);
  assert.doesNotMatch(theme, /#app \{ position:fixed; inset:0/);
  assert.match(theme, /justify-content:flex-start; gap:7px/);
  assert.match(theme, /safe-area-inset-bottom/);
});
