import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("idioma selecionado alcança a interface e o backend de conversas", async () => {
  const i18n = await read("../public/i18n.js");
  const page = await read("../public/configuracoes/geral.html");
  const chat = await read("../public/index.html");
  const api = await read("../functions/api/chat.js");
  assert.match(i18n, /characterData:true/);
  assert.match(i18n, /setLanguage/);
  assert.match(i18n, /target==="pt-BR"/);
  assert.match(i18n, /i18nStatus/);
  assert.match(page, /AlfredI18n\?\.setLanguage/);
  assert.match(chat, /language: localStorage\.getItem\("alfred-language"\)/);
  assert.match(api, /IDIOMAS_RESPOSTA/);
  assert.match(api, /promptIdioma/);
  assert.match(api, /language/);
});

test("a tradução preserva conteúdo de conversas, código e nomes de arquivos", async () => {
  const i18n = await read("../public/i18n.js");
  const home = await read("../public/index.html");
  assert.match(i18n, /\.balao-msg/);
  assert.doesNotMatch(i18n, /\.item-historico/);
  assert.match(home, /class="item-historico[\s\S]{0,120}data-no-translate/);
  assert.match(i18n, /code,pre/);
  assert.match(i18n, /\.file-name/);
  assert.match(i18n, /originalsAttrs/);
  assert.doesNotMatch(i18n, /function excludedAttribute\(el\)\s*\{[^}]*textarea,input/);
  assert.match(i18n, /function translateChunk/);
  assert.match(i18n, /text.length<=850/);
  assert.match(i18n, /serialized.length>600000/);
  assert.match(i18n, /data-msg/);
});

test("todas as páginas HTML públicas carregam os scripts compartilhados", async () => {
  const files = await readdir(new URL("../public/", import.meta.url), { recursive: true });
  const pages = files.filter(file => String(file).endsWith(".html"));
  assert.ok(pages.length >= 18);
  for (const file of pages) {
    const html = await readFile(new URL("../public/" + file, import.meta.url), "utf8");
    assert.match(html, /src="\/navigation\.js"/, file + " sem navigation.js");
  }
});

test("o centro de dados separa retorno e acesso à política de privacidade", async () => {
  const page = await read("../public/dados.html");
  assert.match(page, /data-history-back/);
  assert.match(page, /href="\/privacidade\.html"/);
  assert.match(page, />← Voltar</);
  assert.doesNotMatch(page, /href="\/privacidade\.html">← Privacidade</);
});

test("tema usa tokens claros globais e componentes das páginas auxiliares", async () => {
  const css = await read("../public/theme.css");
  const js = await read("../public/theme.js");
  for (const selector of [".provider-grid",".tool-panel",".arch-node",".live-item",".cartao-perfil",".mensagens"]) {
    assert.ok(css.includes(selector), "seletor ausente: " + selector);
  }
  assert.ok(css.includes("--bg-0:#fff"));
  assert.ok(css.includes("--bg-0:#000"));
  assert.ok(css.includes("--fg-0:#080808"));
  assert.match(css, /color-scheme:light/);
  assert.match(js, /prefers-color-scheme: light/);
  assert.match(js, /meta\[name="color-scheme"\]/);
});


test("navegação preserva destinos href explícitos e não reescreve âncoras por rótulo", async () => {
  const navigation = await read("../public/navigation.js");
  assert.doesNotMatch(navigation, /looksLikeBack/);
  assert.doesNotMatch(navigation, /querySelectorAll\("a\[href\]/);
  assert.match(navigation, /closest\?\.\("button\[data-history-back\]"/);
  assert.match(navigation, /location\.assign\(fallbackPath\(\)\)/);
});
