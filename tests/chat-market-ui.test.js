import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html=await readFile(new URL("../public/index.html",import.meta.url),"utf8");
const css=await readFile(new URL("../public/design-system.css",import.meta.url),"utf8");
const search=await readFile(new URL("../functions/api/search.js",import.meta.url),"utf8");
const settings=await readFile(new URL("../public/configuracoes.html",import.meta.url),"utf8");
const providersSettings=await readFile(new URL("../public/configuracoes/fontes.html",import.meta.url),"utf8");

function extractFunction(name){
  const match=html.match(new RegExp("function "+name+"\\([^)]*\\) \\{[\\s\\S]*?\\n\\}"));
  assert.ok(match,"Função "+name+" encontrada");
  return new Function(match[0]+"; return "+name+";")();
}

test("pesquisa automática não é acionada por conversa ou perguntas conceituais",()=>{
  const shouldSearch=extractFunction("pareceFactual");
  assert.equal(shouldSearch("O que é o conselho de IAs no parâmetro?"),false);
  assert.equal(shouldSearch("Como você se sente?"),false);
  assert.equal(shouldSearch("Explique o que é memória de trabalho."),false);
  assert.equal(shouldSearch("Qual a diferença entre metáfora e metonímia?"),false);
});

test("pesquisa é acionada por pedido explícito e informação atual",()=>{
  const shouldSearch=extractFunction("pareceFactual");
  assert.equal(shouldSearch("Pesquise fontes sobre a Revolta dos Malês."),true);
  assert.equal(shouldSearch("Quais são as últimas notícias de hoje?"),true);
  assert.equal(shouldSearch("Qual é o preço atual do dólar?"),true);
  assert.equal(shouldSearch("O que está acontecendo no mundo hoje?"),true);
});

test("barra lateral mantém navegação útil e fontes de inteligência em configurações",()=>{
  const sidebar=html.slice(html.indexOf('id="barra-lateral"'),html.indexOf('<div class="area-chat">'));
  assert.ok(sidebar.includes('href="/configuracoes.html"'));
  assert.match(sidebar,/Programação/);
  assert.match(settings,/Biblioteca de arquivos/);
  assert.match(settings,/Privacidade e dados/);
  assert.doesNotMatch(sidebar,/Privacidade e dados/);
  assert.doesNotMatch(sidebar,/Fontes de Inteligência|lista-apis/);
  assert.doesNotMatch(html,/id="lista-apis"/);
  assert.match(providersSettings,/id="providers"/);
  assert.match(providersSettings,/test-all/);
  assert.match(providersSettings,/function render\(\)/);
  assert.doesNotMatch(sidebar,/Diagnóstico do Alfred|Sensores e dispositivos|Matemática avançada|Evolução e memória/);
  const menuFerramentas=html.slice(html.indexOf('<details class="menu-compacto menu-ferramentas'),html.indexOf("</details>",html.indexOf('<details class="menu-compacto menu-ferramentas')));
  assert.doesNotMatch(menuFerramentas,/data-modo="busca"|data-modo="estudo"|data-modo="dados"|data-modo="imagem"|data-modo="navegador"/);
  assert.match(menuFerramentas,/data-modo="github"/);
  assert.match(menuFerramentas,/id="btn-camera"/);
  assert.match(menuFerramentas,/id="btn-arquivo"/);
  assert.match(html,/MODO ANÁLISE DE DADOS/);
  assert.doesNotMatch(html,/data-modo="conselho"/);
});

test("a interface não revela identificadores técnicos de modelos nas mensagens",()=>{
  assert.match(html,/nomeAmigavelModelo\(msg\.model\)/);
  assert.match(html,/function nomeAmigavelModelo/);
  assert.ok(html.includes("info.provider"));
  assert.ok(html.includes("nomeAmigavelModelo(info.model)"));
});

test("fontes são discretas, recolhidas e limitadas a três",()=>{
  assert.match(html,/<details class="caixa-fontes">/);
  assert.ok(html.includes("fontesValidas=msg.sources.filter(s=>s.url).slice(0,3)"));
  assert.match(search,/import \{ searchWeb \} from "\.\.\/_web-search\.js"/);
  assert.match(search,/const result = await searchWeb\(query\)/);
  assert.match(search,/return json\(result, 200/);
});

test("tema usa tokens monocromáticos sem forçar dark no design system",async()=>{
  const theme=await readFile(new URL("../public/theme.css",import.meta.url),"utf8");
  assert.match(html,/<html lang="pt-BR" data-tema="escuro">/);
  assert.match(html,/--bg-0: #000000/);
  assert.ok(html.includes("#app .btn-lixeira-chat{width:20px!important"));
  assert.ok(theme.includes("--bg-0:#000"));
  assert.ok(theme.includes("--bg-0:#fff"));
  assert.ok(theme.includes('html[data-tema="claro"]'));
  assert.ok(theme.includes('html[data-tema="escuro"]'));
  assert.doesNotMatch(css,/color-scheme:dark!important/);
});

test("Alfred integra Antigravity e descobre dinamicamente modelos Groq", () => {
  assert.match(html, /antigravity: \{/);
  assert.match(html, /antigravity-carbon/);
  assert.match(html, /fetch\("\/api\/models\/groq"/);
  assert.match(html, /function renderizarOpcoesModelos\(\)/);
  assert.match(html, /modelosGroqTentados/);
  assert.match(html, /const MAX_PROVIDER_ATTEMPTS = 7/);
  assert.doesNotMatch(html, /falhaEspecificaDoModeloGroq/);
  assert.match(html, /provider === "antigravity" \? 15000 : provider === "openrouter" && model === "amazon\/ergo-1\.0" \? 65000 : 18000/);
  assert.match(html, /proximoProviderFallback/);
});
