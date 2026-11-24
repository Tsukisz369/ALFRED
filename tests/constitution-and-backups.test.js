import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const read = path => readFile(new URL(path, import.meta.url));

test("ponto de restauração tem manifesto e cópias idênticas aos Git blobs de origem", async () => {
  const manifest = JSON.parse(await read("../backups/restore-point-2026-11-24/manifest.json"));
  assert.equal(manifest.id, "restore-point-2026-11-24");
  assert.equal(manifest.source_commit, "da5a986971768a57f3f478498ad731b4a895bcad");
  assert.equal(manifest.backup_branch, "backup/restore-point-2026-11-24-before-d1-repair");
  assert.ok(manifest.files.length >= 7);
  for (const item of manifest.files) {
    const content = await read("../" + item.backup);
    const header = Buffer.from("blob " + content.length + "\0");
    const sha = createHash("sha1").update(Buffer.concat([header, content])).digest("hex");
    assert.equal(sha, item.git_blob_sha, "backup divergente: " + item.source);
  }
});

test("limitador de requisições não grava no D1", async () => {
  const auth = String(await read("../functions/_auth.js"));
  const start = auth.indexOf("export async function rateLimit");
  const end = auth.indexOf("\n}", start) + 2;
  const fn = auth.slice(start, end);
  assert.match(fn, /rateLimitBuckets/);
  assert.doesNotMatch(fn, /env\.DB|INSERT INTO|UPDATE /);
});

test("rotas de leitura não executam DDL em tempo de requisição", async () => {
  for (const path of [
    "../functions/api/profile.js",
    "../functions/api/data.js",
    "../functions/api/memory.js",
    "../functions/api/library.js",
    "../functions/api/answers.js",
  ]) {
    const source = String(await read(path));
    assert.doesNotMatch(source, /CREATE TABLE|ALTER TABLE|CREATE INDEX/i, path);
  }
  const answers = String(await read("../functions/api/answers.js"));
  assert.doesNotMatch(answers, /UPDATE alfred_answer_cache SET hits/i);
});

test("falha de limite diário de gravação D1 na conversa não oculta a causa", async () => {
  const api = String(await read("../functions/api/conversations/index.js"));
  assert.match(api, /D1_DAILY_WRITE_LIMIT/);
  assert.match(api, /synced: false/);
  assert.match(api, /daily row write limit/);
});

test("cláusulas pétreas estão documentadas e acessíveis nas configurações", async () => {
  const constitution = String(await read("../docs/CONSTITUICAO-ALFRED.md"));
  const page = String(await read("../public/configuracoes/garantias.html"));
  const settings = String(await read("../public/configuracoes.html"));
  for (const phrase of ["Isolamento", "DDL", "backup", "pull request", "orçamento"]) {
    assert.ok(constitution.toLowerCase().includes(phrase.toLowerCase()), "cláusula ausente: " + phrase);
  }
  assert.match(settings, /configuracoes\/garantias\.html/);
  assert.match(page, /restore-point-2026-11-24/);
  assert.match(page, /backup\/restore-point-2026-11-24-before-d1-repair/);
});
