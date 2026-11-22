import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html=await readFile(new URL("../public/index.html",import.meta.url),"utf8");
const js=await readFile(new URL("../public/model-menu.js",import.meta.url),"utf8");

test("seletor de modelos usa painel portal fixo fora do compositor",()=>{
  assert.match(html,/<script src="\/model-menu\.js"><\/script>/);
  assert.match(html,/\.menu-modelos-painel-portal\s*\{/);
  assert.match(html,/position:fixed!important/);
  assert.match(html,/max-width:calc\(100vw - 24px\)/);
});

test("posicionamento considera limites horizontais e verticais da viewport",()=>{
  assert.match(js,/getBoundingClientRect\(\)/);
  assert.match(js,/visualViewport/);
  assert.match(js,/Math\.min\(270,vw-margin\*2\)/);
  assert.match(js,/Math\.max\(offsetLeft\+margin/);
  assert.match(js,/top=anchor\.top\+offsetTop-height-8/);
  assert.match(js,/offsetTop\+vh-height-margin/);
});

test("painel acompanha redimensionamento, rolagem e teclado virtual e retorna ao details ao fechar",()=>{
  assert.match(js,/window\.addEventListener\("resize",place/);
  assert.match(js,/window\.addEventListener\("scroll",place,true\)/);
  assert.match(js,/visualViewport\?\.addEventListener\("resize",place/);
  assert.match(js,/visualViewport\?\.addEventListener\("scroll",place/);
  assert.match(js,/document\.body\.appendChild\(panel\)/);
  assert.match(js,/home\.insertBefore\(panel/);
  assert.match(js,/details\.addEventListener\("toggle"/);
  assert.match(js,/event\.key==="Escape"/);
});

test("mantém o seletor original, opções e identificadores de modelos",()=>{
  assert.match(html,/id="menu-modelos"/);
  assert.match(html,/data-modelo="auto"/);
  assert.match(html,/data-modelo="gemini-flash"/);
  assert.match(html,/data-modelo="groq-llama"/);
  assert.match(html,/data-modelo="openrouter-free"/);
});
