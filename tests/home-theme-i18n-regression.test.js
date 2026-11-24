import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("a tela inicial não força a paleta escura por cima do tema global", async () => {
  const html = await read("../public/index.html");
  const theme = await read("../public/theme.css");
  assert.doesNotMatch(html, /color-scheme:dark!important/);
  assert.doesNotMatch(html, /--(?:bg|fg)-[0-4]:#[0-9a-f]{3,8}!important/i);
  assert.match(theme, /html\[data-tema\] #app \.msg\.alfred \.balao-msg/);
  assert.match(theme, /html\[data-tema\] #app \.msg\.usuario \.balao-msg/);
});

test("os rótulos centrais da página inicial e das configurações têm traduções locais", async () => {
  const i18n = await read("../public/i18n.js");
  for (const source of [
    "Notícias", "IA & Tecnologia", "Ciência", "Redação", "Imagem", "Código",
    "Mensagem para Alfred", "Programação", "Automático", "Memória de conversas:",
    "tópicos no total", "Personalização", "Inteligência e integrações",
    "Provedores, modelos, estado e testes", "Biblioteca de arquivos", "Centro de dados",
    "Relatar um bug", "Informações legais"
  ]) {
    assert.ok(i18n.includes(JSON.stringify(source)), "tradução local ausente: " + source);
  }
  assert.match(i18n, /const inFlight=new Map\(\)/);
  assert.match(i18n, /if\(inFlight\.has\(key\)\)/);
  assert.match(i18n, /alfred-i18n-cache-v6/);
});

test("o cache do aplicativo acompanha as versões atuais de tema e tradução", async () => {
  const sw = await read("../public/service-worker.js");
  assert.match(sw, /alfred-shell-v11/);
  assert.match(sw, /\/theme\.css\?v=5/);
  assert.match(sw, /\/i18n\.js\?v=6/);
});
