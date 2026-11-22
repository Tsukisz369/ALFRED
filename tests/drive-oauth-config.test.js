import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const drive = await readFile(new URL("../functions/api/drive.js", import.meta.url), "utf8");
const callback = await readFile(new URL("../functions/api/drive/callback.js", import.meta.url), "utf8");
const page = await readFile(new URL("../public/biblioteca.html", import.meta.url), "utf8");

test("Google Drive usa o domínio canônico no redirect OAuth", () => {
  const expected = "https://alfred.kimpierre.com.br/api/drive/callback";
  assert.ok(drive.includes(expected));
  assert.ok(callback.includes(expected));
  assert.equal((drive + callback).includes("https://alfred-2m6.pages.dev/api/drive/callback"), false);
});

test("status do Drive identifica credenciais ausentes ou chave inválida", () => {
  assert.match(drive, /GOOGLE_CLIENT_ID/);
  assert.match(drive, /GOOGLE_CLIENT_SECRET/);
  assert.match(drive, /DRIVE_TOKEN_ENCRYPTION_KEY/);
  assert.match(drive, /missing,invalid/);
  assert.match(drive, /64/);
});

test("a página verifica a configuração antes de iniciar OAuth", () => {
  assert.ok(page.includes(`fetch("/api/drive?action=status"`));
  assert.ok(page.includes(`fetch("/api/drive?action=status"`));
  assert.ok(page.includes(`fetch("/api/drive?action=status"`));
});
