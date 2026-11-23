import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
const settings = readFileSync(new URL("../public/configuracoes.html", import.meta.url), "utf8");

test("resumo operacional registra provedor, fallback, falha e resposta real", () => {
  assert.match(html, /const trace = Array\.isArray\(opcoes\.trace\)/);
  assert.match(html, /Provedor acionado/);
  assert.match(html, /Fallback acionado/);
  assert.match(html, /Falha no provedor/);
  assert.match(html, /Resposta recebida/);
  assert.match(html, /trace: trilhaOperacional/);
});

test("menu de configurações usa ícones SVG consistentes em vez de glifos Unicode", () => {
  assert.match(settings, /class="item-icon"/);
  assert.match(settings, /<svg viewBox="0 0 24 24"/);
  assert.doesNotMatch(settings, /<i>[◉◎✧✓⊞⌘◇▤⇩⚑]<\/i>/);
});
