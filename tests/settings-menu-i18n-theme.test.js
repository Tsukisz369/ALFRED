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
  assert.match(api, /traduzirLoteGoogle/);
  assert.match(api, /sl=auto/);
  assert.match(api, /failed/);
  assert.match(i18n, /alfred-i18n-cache-v6/);
  assert.match(api, /rateLimit/);
});

test("todas as páginas HTML públicas recebem as versões atuais dos recursos globais", async () => {
  const files = await readdir(new URL("../public/", import.meta.url), { recursive: true });
  const pages = files.filter(file => String(file).endsWith(".html"));
  assert.ok(pages.length >= 18);
  for (const file of pages) {
    const html = await readFile(new URL("../public/" + file, import.meta.url), "utf8");
    assert.ok(html.includes('href="/theme.css?v=6"') || html.includes('href="/theme.css?v=5"') || html.includes('href="/theme.css?v=4"'), file + " sem tema atualizado");
    assert.ok(html.includes('src="/theme.js?v=2"'), file + " sem script de tema v2");
    assert.ok(html.includes('src="/i18n.js?v=6"'), file + " sem tradutor v6");
    assert.ok(html.includes('href="/design-system.css?v=8"') || html.includes('href="/design-system.css?v=9"'), file + " sem design system atualizado");
  }
});



test("tema monocromático cobre branco integral e preto integral sem forçar dark", async () => {
  const css = await read("../public/theme.css");
  const design = await read("../public/design-system.css");
  assert.ok(css.includes("--bg-0:#fff"));
  assert.ok(css.includes("--bg-0:#000"));
  assert.ok(css.includes('html[data-tema="claro"]'));
  assert.ok(css.includes('html[data-tema="escuro"]'));
  assert.ok(css.includes("menu-modelos-painel-portal"));
  assert.ok(css.includes("min-height:58px"));
  assert.ok(css.includes("gap:12px!important"));
  assert.ok(!design.includes("color-scheme:dark!important"));
  assert.ok(!design.includes("html,body{background-color:#000!important"));
});
 
test("todas as páginas carregam as versões atuais dos estilos e do tradutor", async () => {
  const files = await readdir(new URL("../public/", import.meta.url), { recursive: true });
  for (const file of files.filter(item => String(item).endsWith(".html"))) {
    const html = await readFile(new URL("../public/" + file, import.meta.url), "utf8");
    assert.ok(/theme\.css\?v=[456]/.test(html), file + " sem tema atualizado");
    assert.ok(html.includes("theme.js?v=2"), file + " sem script de tema v2");
    assert.ok(html.includes("i18n.js?v=6"), file + " sem tradutor v6");
    assert.ok(html.includes("design-system.css?v=8") || html.includes("design-system.css?v=9"), file + " sem design system atualizado");
  }
});
