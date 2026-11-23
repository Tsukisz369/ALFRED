import test from "node:test";
import assert from "node:assert/strict";
import { normalizarTermosMKQA, recuperarContextoMKQA } from "../functions/_qa-context.js";

test("normaliza termos em português removendo acentos e palavras curtas", () => {
  assert.deepEqual(normalizarTermosMKQA("O que foi a Revolução Francesa?"), ["que", "foi", "revolucao", "francesa"]);
});

test("recupera contexto MKQA em português com fonte e licença", async () => {
  let bound = [];
  const db = {
    prepare(sql) {
      assert.match(sql, /dataset=\? AND language=\?/);
      return { bind(...values) {
        bound = values;
        return { async all() { return { results: [{
          question: "O que foi a Revolução Francesa?",
          answer: "Foi um processo político e social iniciado em 1789.",
          source_url: "https://example.org/mkqa",
          license: "CC BY-SA 3.0"
        }] }; } };
      } };
    }
  };
  const context = await recuperarContextoMKQA(db, "O que foi a Revolução Francesa?");
  assert.match(context, /CONTEXTO RECUPERADO DA BASE MKQA/);
  assert.match(context, /processo político e social/);
  assert.match(context, /CC BY-SA 3.0/);
  assert.equal(bound[0], "mkqa");
  assert.equal(bound[1], "pt");
});

test("não consulta a base quando o idioma não é português", async () => {
  const db = { prepare() { throw new Error("não deveria consultar"); } };
  assert.equal(await recuperarContextoMKQA(db, "French Revolution", { language: "en" }), "");
});
