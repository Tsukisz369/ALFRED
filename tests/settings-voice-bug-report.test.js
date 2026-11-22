import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const read=p=>readFile(new URL("../"+p,import.meta.url),"utf8");
test("settings pages expose language, developer toggle and bug attachments",async()=>{
 const general=await read("public/configuracoes/geral.html");
 const developer=await read("public/configuracoes/desenvolvedor.html");
 const diagnostics=await read("public/configuracoes/diagnostico.html");
 assert.ok(general.includes('id="language"'));
 assert.ok(developer.includes('id="developer-enabled"'));
 assert.ok(diagnostics.includes('id="images"'));
 assert.ok(diagnostics.includes('/api/bug-report'));
});
test("bug report endpoint requires authenticated same-origin request and saves image blobs",async()=>{const s=await read("functions/api/bug-report.js");for(const v of ["sameOrigin(request)","getUser(request,env)","rateLimit(","github_connections","/git/blobs","/git/trees","/git/commits"])assert.ok(s.includes(v),v)});
test("main interface includes settings, boss forms, photo affordance and brain icon",async()=>{const s=await read("public/index.html");for(const v of ["/configuracoes.html","option value=\"Chefe\"","option value=\"Chefa\"","foto-upload-trigger",'data-lucide="brain"',"Salvar preferências","/i18n.js"])assert.ok(s.includes(v),v)});
test("voice response returns to native speech synthesis before remote TTS fallback",async()=>{const s=await read("public/index.html");assert.ok(s.includes("SpeechSynthesisUtterance"));assert.ok(s.includes('if(rms>0.009)'))});
