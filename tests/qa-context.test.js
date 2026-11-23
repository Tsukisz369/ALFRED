import test from "node:test";
import assert from "node:assert/strict";
import { normalizarTermosMKQA, recuperarContextoMKQA } from "../functions/_qa-context.js";

test("normaliza português, remove acentos, stopwords e duplicatas", () => {
  assert.deepEqual(normalizarTermosMKQA("O que foi a Revolução Francesa?"), ["revolucao", "francesa"]);
});

test("prefere correspondência estrita e inclui fonte/licença", async () => {
  let bound = [], sqlSeen = "";
  const db = { prepare(sql) {
    sqlSeen = sql;
    return { bind(...values) {
      bound = values;
      return { async all() { return { results: [
        { question: "Revolução Francesa", answer: "Processo político iniciado em 1789.", source_url: "https://example.org/a", license: "CC BY-SA 3.0" },
        { question: "França", answer: "A Revolução Francesa transformou a França.", source_url: "https://example.org/b", license: "CC BY-SA 3.0" }
      ] }; } };
    } };
  } };
  const context = await recuperarContextoMKQA(db, "O que foi a Revolução Francesa?");
  assert.match(sqlSeen, / AND /);
  assert.match(context, /CONTEXTO RECUPERADO DA BASE MKQA/);
  assert.match(context, /Processo político iniciado em 1789/);
  assert.match(context, /CC BY-SA 3.0/);
  assert.equal(bound[0], "mkqa");
  assert.equal(bound[1], "pt");
  assert.equal((context.match(/Pergunta relacionada:/g) || []).length, 2);
});

test("usa busca ampliada OR quando a busca estrita não encontra registros", async () => {
  const sqlCalls = [];
  const db = { prepare(sql) {
    sqlCalls.push(sql);
    return { bind() { return { async all() { return { results: sqlCalls.length === 1 ? [] : [
      { question: "Quem canta te amo como se não houvesse amanhã?", answer: "Chris Young", source_url: "https://example.org", license: "CC BY-SA 3.0" }
    ] }; } }; } };
  } };
  const context = await recuperarContextoMKQA(db, "quem canta te amo como se não houvesse amanhã");
  assert.equal(sqlCalls.length, 2);
  assert.match(sqlCalls[0], / AND /);
  assert.match(sqlCalls[1], / OR /);
  assert.match(context, /Chris Young/);
});

test("não consulta a base em idioma não suportado ou sem termos úteis", async () => {
  const db = { prepare() { throw new Error("não deveria consultar"); } };
  assert.equal(await recuperarContextoMKQA(db, "French Revolution", { language: "en" }), "");
  assert.equal(await recuperarContextoMKQA(db, "que foi para com"), "");
});

test("retorna vazio sem correspondências", async () => {
  const db = { prepare() { return { bind() { return { async all() { return { results: [] }; } }; } }; } };
  assert.equal(await recuperarContextoMKQA(db, "Revolução Francesa"), "");
});
