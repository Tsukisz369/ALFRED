import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { KNOWLEDGE_BASE, searchKnowledge } from "../functions/_knowledge-base.js";

const html=await readFile(new URL("../public/index.html",import.meta.url),"utf8");
const fallback=await readFile(new URL("../functions/api/fallback.js",import.meta.url),"utf8");
const icon=await readFile(new URL("../public/icons/alfred.svg",import.meta.url),"utf8");
const sw=await readFile(new URL("../public/service-worker.js",import.meta.url),"utf8");

test("identidade visual usa cérebro no login, boas-vindas e mensagens do Alfred",()=>{
  assert.ok((html.match(/data-lucide="brain"/g)||[]).length>=3);
  assert.doesNotMatch(html,/data-lucide="shield-check" class="icone-marca"/);
  assert.match(icon,/<svg/);
  assert.match(icon,/stroke="#ffffff"/);
  assert.doesNotMatch(icon,/M256 58 411 116/);
});

test("chips de sugestão apenas preenchem a caixa e deixam o envio ao usuário",()=>{
  const start=html.indexOf("// Chips de sugestão");
  const end=html.indexOf("// Fechamento consistente",start);
  const handler=html.slice(start,end);
  assert.match(handler,/input\.value = chip\.dataset\.msg/);
  assert.match(handler,/input\.focus\(\)/);
  assert.doesNotMatch(handler,/enviarMensagem\(/);
});

test("seletor de modelo fica levemente mais largo e em formato de cápsula",()=>{
  assert.match(html,/\.menu-modelos summary\{[^}]*min-width:78px[^}]*border-radius:18px/);
  assert.match(html,/\.menu-modelos summary\{height:34px;min-width:82px/);
});

test("Alfred mantém personalidade de mordomo britânico e preferência de voz en-GB",()=>{
  assert.match(html,/Você é Alfred Pennyworth/);
  assert.match(html,/mordomo britânico clássico/);
  assert.match(html,/humor seco, sutil e inteligente/);
  assert.match(html,/fala\.lang = ingles \? "en-GB" : "pt-BR"/);
  assert.match(fallback,/const LOCAL_PERSONA/);
  assert.match(fallback,/cadência culta/);
});

test("biblioteca offline tem pelo menos 60 artigos e cobre novas áreas",()=>{
  assert.ok(KNOWLEDGE_BASE.length>=60);
  assert.ok(searchKnowledge("saudação agradecimento conversa cotidiana").some(x=>x.id==="everyday-conversation"));
  assert.ok(searchKnowledge("reconhecer intenção e contexto da pergunta").some(x=>x.id==="intent-detection"));
  assert.ok(searchKnowledge("literatura narrador e interpretação").some(x=>x.id==="reading-literature"));
  assert.ok(searchKnowledge("dados estatística amostra correlação").some(x=>x.id==="statistics-data-literacy"));
  assert.ok(searchKnowledge("química reações e ligações").some(x=>x.id==="chemistry-foundations"));
  assert.ok(searchKnowledge("idioma inglês pronúncia britânica").some(x=>x.id==="language-learning"));
});

test("fallback usa modelo conversacional e respostas locais comuns sem alegar ferramentas",()=>{
  assert.match(fallback,/env\.AI\.run\("@cf\/zai-org\/glm-4\.7-flash"/);
  assert.match(fallback,/function commonConversationReply/);
  assert.match(fallback,/mode:"local-conversation"/);
  assert.match(fallback,/não fez uma busca ao vivo/);
});

test("PWA renova o cache para atualizar o novo ícone",()=>{
  assert.match(sw,/alfred-shell-v15/);
  assert.match(sw,/alfred-core\\.js/);
  assert.match(sw,/\/icons\/alfred\.svg/);
});
