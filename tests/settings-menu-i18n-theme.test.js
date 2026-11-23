import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("menu de configurações remove perfil redundante e inclui termos sem duplicar privacidade", async () => {
  const html = await read("../public/configuracoes.html");
  assert.doesNotMatch(html, /Perfil pessoal/);
  assert.match(html, /Aparência e idioma/);
  assert.match(html, /Fontes de inteligência/);
  assert.match(html, /href="\/termos"/);
  assert.equal((html.match(/href="\/termos"/g) || []).length, 1);
  assert.equal((html.match(/Privacidade e dados/g) || []).length, 1);
  assert.match(html, /place-items:center/);
});

test("painel de fontes consulta configuração real e testa provedores na própria página", async () => {
  const html = await read("../public/configuracoes/fontes.html");
  assert.match(html, /fetch\("\/api\/config"/);
  assert.match(html, /fetch\("\/api\/chat"/);
  assert.match(html, /testProvider/);
  assert.match(html, /openrouter\/free/);
  assert.doesNotMatch(html, /href="\/"[^>]*>Abrir painel de fontes/);
});

test("provedores não ocupam mais espaço no menu lateral do chat", async () => {
  const html = await read("../public/index.html");
  assert.doesNotMatch(html, /class="secao-lateral secao-provedores"/);
  assert.doesNotMatch(html, /id="lista-apis"/);
});

test("fallbacks não exibem popups e registram provedor/modelo no pensamento", async () => {
  const html = await read("../public/index.html");
  assert.doesNotMatch(html, /toast\([^;]*(?:falhou — tentando|falhou\. Ativando contingência|recusou uma pergunta jurídica)/i);
  assert.match(html, /title:"Modelo indisponível"/);
  assert.match(html, /String\(model\)/);
  assert.match(html, /title:"Provedor alternativo"/);
  assert.match(html, /resumo-pensamento/);
});

test("aparência oferece escuro, claro e preferência do sistema", async () => {
  const html = await read("../public/configuracoes/geral.html");
  assert.match(html, /value="dark"/);
  assert.match(html, /value="light"/);
  assert.match(html, /value="system"/);
  assert.match(html, /alfred-theme/);
  const theme = await read("../public/theme.js");
  assert.match(theme, /prefers-color-scheme: light/);
  assert.ok(theme.includes("dataset.tema"));
});

test("idiomas incluem uma lista ampla e a tradução é processada pelo endpoint do Alfred", async () => {
  const html = await read("../public/configuracoes/geral.html");
  const i18n = await read("../public/i18n.js");
  const api = await read("../functions/api/translate.js");
  for (const language of ["en","es","fr","de","it","ja","ko","zh-CN","ar","hi","ru","uk","nl","pl","tr","th","vi","id","sw"]) {
    assert.ok(html.includes('value="' + language + '"'), "idioma ausente: " + language);
  }
  assert.match(i18n, /fetch\("\/api\/translate"/);
  assert.match(i18n, /\.balao-msg/);
  assert.match(api, /translate\.googleapis\.com/);
  assert.match(api, /api\.mymemory\.translated\.net/);
  assert.match(api, /rateLimit/);
});

test("todas as páginas HTML públicas recebem o tema e a tradução globais", async () => {
  const files = await readdir(new URL("../public/", import.meta.url), { recursive: true });
  const pages = files.filter(file => String(file).endsWith(".html"));
  assert.ok(pages.length >= 18);
  for (const file of pages) {
    const html = await readFile(new URL("../public/" + file, import.meta.url), "utf8");
    assert.match(html, /href="\/theme\.css/ , file + " sem theme.css");
    assert.match(html, /src="\/theme\.js"/, file + " sem theme.js");
    assert.match(html, /src="\/i18n\.js"/, file + " sem i18n.js");
  }
});
