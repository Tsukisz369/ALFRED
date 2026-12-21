import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const read=path=>readFile(new URL(path,import.meta.url),"utf8");
test("configurações expõem somente as seis seções aprovadas",async()=>{
 const html=await read("../public/configuracoes.html");
 for(const href of ["/configuracoes/geral.html","/dados.html","/plugins.html","/configuracoes/diagnostico.html","/termos","/privacidade"])assert.ok(html.includes('href="'+href+'"'),"link ausente: "+href);
 for(const dead of ["/configuracoes/fontes.html","/configuracoes/verificacao.html","/configuracoes/desenvolvedor.html","/codex.html","/biblioteca.html","/configuracoes/garantias.html"])assert.ok(!html.includes(dead),"link removido ainda presente: "+dead);
 assert.equal((html.match(/class="item"/g)||[]).length,6);
});
test("plugins mantém conexões reais de GitHub e Google Drive",async()=>{
 const page=await read("../public/plugins.html");assert.match(page,/Integrações da sua conta/);assert.match(page,/fetch\("\/api\/github"/);assert.match(page,/fetch\("\/api\/drive\?action=status"/);assert.match(page,/loadConnections\(\)/);assert.match(page,/drive-tool-load/);
});
test("relato de bug continua conectado à API autenticada",async()=>{const page=await read("../public/configuracoes/diagnostico.html");assert.match(page,/fetch\("\/api\/bug-report"/);assert.match(page,/Enviar relatório/);});
test("aparência e idioma continuam oferecendo os três modos de tema",async()=>{const page=await read("../public/configuracoes/geral.html");for(const value of ["dark","light","system"])assert.ok(page.includes('value="'+value+'"'));assert.match(page,/AlfredTheme/);assert.match(page,/AlfredI18n/);});
test("centro de dados mantém exportação e controles de exclusão",async()=>{const page=await read("../public/dados.html");assert.match(page,/api\/data/);assert.match(page,/export/i);});
test("ferramentas autenticadas do chat continuam disponíveis",async()=>{const chat=await read("../functions/api/chat.js"),tools=await read("../functions/api/assistant-tools.js");assert.match(chat,/GEMINI_ACCOUNT_TOOLS/);assert.match(tools,/github_list_files/);assert.match(tools,/drive_list_files/);});

test("integração GitHub permanece somente de leitura após a remoção do Codex",async()=>{
 const api=await read("../functions/api/github.js");
 assert.match(api,/permissions\?\.pull/);
 assert.doesNotMatch(api,/create_pr|commitFilesAtomically|onRequestPut|contents: Read and write/i);
 const plugins=await read("../public/plugins.html");
 assert.doesNotMatch(plugins,/biblioteca\.html/);
});
