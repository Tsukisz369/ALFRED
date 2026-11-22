import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
const composerSource = await readFile(new URL("../public/composer.js", import.meta.url), "utf8");
const menuStart = html.indexOf('<details class="menu-compacto menu-ferramentas');
const menu = html.slice(menuStart, html.indexOf("</details>", menuStart));

function loadComposer() {
  const window = {};
  runInNewContext(composerSource, { window });
  return window.AlfredComposer;
}

test("o campo usa espelho CSS Grid para crescer com o texto, sem depender de altura inline", () => {
  assert.match(html, /id="composer-textarea-wrap"[^>]*data-replicated-value=""/);
  assert.match(html, /composer-textarea-wrap::after/);
  assert.match(html, /content:attr\(data-replicated-value\) "\ "/.test ? /content:attr\(data-replicated-value\)/ : /content:attr\(data-replicated-value\)/);
  assert.match(html, /grid-template-rows:minmax\(28px,auto\)/);
  assert.match(html, /white-space:pre-wrap/);
  assert.match(html, /overflow-wrap:anywhere/);
  assert.doesNotMatch(html, /ta\.style\.height\s*=\s*["']auto/);
  assert.doesNotMatch(html, /ta\.style\.height\s*=\s*Math/);
  assert.match(html, /max-height:min\(62dvh,560px\)/);
  assert.match(html, /max-height:128px/);
});

test("digitação, colagem e exclusão sincronizam o texto espelhado inclusive com quebras de linha", () => {
  const api = loadComposer();
  const textarea = { value: "primeira linha\nsegunda linha" };
  const mirror = { dataset: {} };
  api.sync(textarea, mirror);
  assert.equal(mirror.dataset.replicatedValue, textarea.value);
  textarea.value = "texto colado\ncom várias linhas\ne acentos: ação";
  api.sync(textarea, mirror);
  assert.equal(mirror.dataset.replicatedValue, textarea.value);
  textarea.value = "";
  api.sync(textarea, mirror);
  assert.equal(mirror.dataset.replicatedValue, "");
});

test("maximizar e restaurar alteram estado visual, acessibilidade e foco", () => {
  const api = loadComposer();
  const classes = new Set();
  const composer = {
    classList: { toggle(name) { if (classes.has(name)) { classes.delete(name); return false; } classes.add(name); return true; } },
    querySelector() { return mirror; }
  };
  const attrs = {};
  const button = { setAttribute(k,v) { attrs[k]=v; }, title:"", textContent:"" };
  const mirror = { dataset: {} };
  let focused = 0;
  const textarea = { value:"texto longo\nsegunda linha", focus() { focused++; } };
  assert.equal(api.toggle(composer, button, textarea), true);
  assert.equal(classes.has("composer-maximizado"), true);
  assert.equal(attrs["aria-pressed"], "true");
  assert.equal(attrs["aria-label"], "Restaurar área de escrita");
  assert.equal(button.textContent, "⤡");
  assert.equal(mirror.dataset.replicatedValue, textarea.value);
  assert.equal(focused, 1);
  assert.equal(api.toggle(composer, button, textarea), false);
  assert.equal(classes.has("composer-maximizado"), false);
  assert.equal(attrs["aria-pressed"], "false");
  assert.equal(attrs["aria-label"], "Maximizar área de escrita");
  assert.equal(button.textContent, "⤢");
});

test("eventos de edição, composição e redimensionamento mantêm o espelho atualizado", () => {
  assert.match(html, /addEventListener\("input", redimensionarTextarea\)/);
  assert.match(html, /addEventListener\("change", redimensionarTextarea\)/);
  assert.match(html, /addEventListener\("compositionend", redimensionarTextarea\)/);
  assert.match(html, /window\.addEventListener\("resize", redimensionarTextarea/);
  assert.match(html, /visualViewport\?\.addEventListener\("resize", redimensionarTextarea/);
  assert.match(html, /redimensionarTextarea\(\);/);
});

test("menu de ferramentas mantém câmera, arquivo e GitHub e oculta as cinco opções solicitadas", () => {
  assert.match(menu, /id="btn-camera"/);
  assert.match(menu, /id="btn-arquivo"/);
  assert.match(menu, /data-modo="github"/);
  for (const mode of ["busca", "navegador", "imagem", "estudo", "dados"]) {
    assert.doesNotMatch(menu, new RegExp('data-modo="' + mode + '"'));
  }
});

test("recursos de envio, voz, câmera visível e seleção de modelo continuam presentes", () => {
  assert.match(html, /id="btn-enviar"/);
  assert.match(html, /id="btn-microfone"/);
  assert.match(html, /id="btn-camera-visivel"/);
  assert.match(html, /id="menu-modelos"/);
});
