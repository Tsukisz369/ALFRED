import test from "node:test";
import assert from "node:assert/strict";
import { readFile,readdir } from "node:fs/promises";
const read=path=>readFile(new URL(path,import.meta.url),"utf8");
test("menu de configurações contém somente as seis seções aprovadas",async()=>{
 const html=await read("../public/configuracoes.html");
 for(const label of ["Aparência e idioma","Centro de dados","Plugins e integrações","Relatar um bug","Termos de Serviço","Privacidade e dados"])assert.ok(html.includes(label),label);
 for(const dead of ["Fontes de inteligência","Verificação","Modo desenvolvedor","Biblioteca de arquivos","Constituição e restauração"])assert.ok(!html.includes(dead),dead);
});
test("chat mantém seletores funcionais do compositor e modelos",async()=>{
 const html=await read("../public/index.html");
 for(const selector of ['id="menu-modelos"','id="select-modelo"','id="status-modelo"','id="input-chat"','id="composer-textarea-wrap"'])assert.ok(html.includes(selector),selector);
});
test("aparência oferece tema escuro, claro e automático",async()=>{
 const html=await read("../public/configuracoes/geral.html");for(const value of ["dark","light","system"])assert.ok(html.includes('value="'+value+'"'));
 const theme=await read("../public/theme.js");assert.match(theme,/prefers-color-scheme: light/);assert.ok(theme.includes("dataset.tema"));
});
test("páginas públicas não mantêm links para as seções removidas",async()=>{
 const files=await readdir(new URL("../public/",import.meta.url),{recursive:true}),pages=files.filter(file=>String(file).endsWith(".html"));assert.ok(pages.length>=14);
 for(const file of pages){const html=await read("../public/"+file);assert.doesNotMatch(html,/href=["'][^"']*(?:configuracoes\/fontes|configuracoes\/verificacao|configuracoes\/desenvolvedor|codex\.html|biblioteca\.html|configuracoes\/garantias)/i,file);}
});
