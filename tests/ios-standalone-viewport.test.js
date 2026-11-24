import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("PWA no iPhone usa a altura da janela quando standalone está sem teclado", async () => {
  const ui = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(ui, /window\.matchMedia\("\(display-mode: standalone\)"\)/);
  assert.match(ui, /const tecladoAberto=Boolean\(instalado && campoEditavel && vv/);
  assert.match(ui, /instalado && !tecladoAberto\s*\? window\.innerHeight/);
  assert.match(ui, /: \(vv\?\.height \|\| window\.innerHeight\)/);
});

test("PWA atualiza a altura quando o teclado ou a orientação mudam", async () => {
  const ui = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(ui, /visualViewport\?\.addEventListener\("resize",ajustarAlturaVisual/);
  assert.match(ui, /window\.addEventListener\("resize",ajustarAlturaVisual/);
  assert.match(ui, /window\.addEventListener\("focusin",ajustarAlturaVisual/);
  assert.match(ui, /window\.addEventListener\("focusout"/);
  assert.match(ui, /window\.addEventListener\("orientationchange"/);
});

test("CSS standalone respeita a altura dinâmica calculada para o viewport", async () => {
  const css = await readFile(new URL("../public/design-system.css", import.meta.url), "utf8");
  assert.match(css, /html\\.modo-app-instalado #app\\{height:var\\(--altura-visual,100dvh\\);min-height:0\\}/);
});

test("service worker invalida o shell antigo para entregar o ajuste de viewport", async () => {
  const sw = await readFile(new URL("../public/service-worker.js", import.meta.url), "utf8");
  assert.match(sw, /alfred-shell-v13/);
});
