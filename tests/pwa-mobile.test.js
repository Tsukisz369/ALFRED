import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html=await readFile(new URL("../public/index.html",import.meta.url),"utf8");
const css=await readFile(new URL("../public/design-system.css",import.meta.url),"utf8");
const manifest=JSON.parse(await readFile(new URL("../public/manifest.webmanifest",import.meta.url),"utf8"));
const sw=await readFile(new URL("../public/service-worker.js",import.meta.url),"utf8");
const icon=await readFile(new URL("../public/icons/alfred.svg",import.meta.url),"utf8");

test("Alfred declara metadados e manifesto de aplicativo instalável",()=>{
  assert.match(html,/rel="manifest" href="\/manifest\.webmanifest"/);
  assert.match(html,/apple-mobile-web-app-capable/);
  assert.match(html,/apple-mobile-web-app-status-bar-style" content="black"/);
  assert.doesNotMatch(html,/apple-mobile-web-app-status-bar-style" content="black-translucent"/);
  assert.equal(manifest.display,"standalone");
  assert.equal(manifest.start_url,"/");
  assert.ok(manifest.icons.some(item=>item.src==="/icons/alfred.svg"&&item.sizes==="192x192"));
  assert.ok(manifest.icons.some(item=>item.src==="/icons/alfred.svg"&&item.sizes==="512x512"));
  assert.match(icon,/<svg[\s>]/);
});

test("aviso de instalação distingue iOS, Android e modo standalone",()=>{
  assert.match(html,/beforeinstallprompt/);
  assert.match(html,/navigator\.standalone/);
  assert.match(html,/display-mode: standalone/);
  assert.match(html,/iPhone\|iPad\|iPod/);
  assert.match(html,/Android/);
  assert.match(html,/Adicionar à Tela de Início/);
  assert.match(html,/serviceWorker\.register/);
});

test("service worker mantém APIs fora do cache e oferece shell offline",()=>{
  assert.match(sw,/request\.method!=="GET"/);
  assert.match(sw,/url\.pathname\.startsWith\("\/api\/"\)/);
  assert.match(sw,/request\.mode==="navigate"/);
  assert.match(sw,/caches\.match\("\/"\)/);
});

test("desktop compacto e campo de mensagem sem sombra",()=>{
  assert.match(css,/@media\(min-width:901px\)/);
  assert.match(css,/#composer:focus-within\{box-shadow:none!important/);
  assert.match(css,/#composer \.input-chat:focus\{box-shadow:none!important/);
});
