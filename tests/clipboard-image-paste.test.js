import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("chat accepts pasted clipboard images without opening the file picker", async () => {
  const source = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(source, /document\.addEventListener\("paste"/);
  assert.match(source, /event\.clipboardData\.items/);
  assert.match(source, /item\.kind === "file"/);
  assert.match(source, /getAsFile\\?\\.\\(\\)/);
  assert.match(source, /await anexarImagemAoChat\(file\)/);
  assert.match(source, /event\.preventDefault\(\)/);
});

test("pasted images reuse the existing preview and vision-analysis pipeline", async () => {
  const source = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(source, /async function anexarImagemAoChat\(file\)/);
  assert.match(source, /estado\.imagemPendente = \{ file: imagem, dataUrl, mime: file\.type, previewUrl:/);
  assert.match(source, /atualizarImagemPendente\(\)/);
  assert.match(source, /fetch\("\/api\/vision"/);
  assert.match(source, /!\["image\/jpeg","image\/png","image\/webp"\]\.includes\(file\.type\)/);
});

test("normal text pastes and form controls are not intercepted", async () => {
  const source = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(source, /if \(!estado\.logado \|\| estado\.pensando \|\| !event\.clipboardData\) return/);
  assert.match(source, /target\.isContentEditable/);
  assert.match(source, /INPUT\|SELECT\|BUTTON/);
  assert.match(source, /if \(!file\) return/);
});
