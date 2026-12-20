import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("arquitetura multimodelo ativa complexidade alta e prioridade de engenharia no roteamento automático", async () => {
  const page = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(page, /const sinaisAltos = [^;]*multimodelo[^;]*roteamento inteligente[^;]*fallback autom/);
  assert.match(page, /const trabalhoAgente = [^;]*multimodelo[^;]*roteamento inteligente[^;]*fallback autom/);
  assert.match(page, /const ordem = trabalhoAgente \? \[\["openrouter", "openrouter-ergo"\]/);
});
