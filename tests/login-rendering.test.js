import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Script } from "node:vm";

test("scripts inline não bloqueiam a inicialização do login e do OAuth", async () => {
  const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
    .filter(([, attributes]) => !/\bsrc\s*=/.test(attributes) && !/\btype\s*=\s*["']module["']/i.test(attributes));

  assert.ok(scripts.length > 0, "a página deve conter scripts inline para validar");
  for (const [index, [, , source]] of scripts.entries()) {
    assert.doesNotThrow(
      () => new Script(source, { filename: "public/index.html:inline-" + (index + 1) }),
      "o script inline " + (index + 1) + " deve compilar antes da inicialização do login"
    );
  }

  assert.match(html, /data-oauth="google"/);
  assert.match(html, /prepararAuthExterna\(\);/);
  assert.match(html, /verificarSessao\(\);/);
  assert.ok(html.includes('else if(quantidadeHabilitada)statusAuthExterno("Autenticação pronta. Escolha um provedor para entrar.");'));
});
