import test from "node:test";
import assert from "node:assert/strict";
import { normalizarTermosMKQA, rankearExemplosMKQA, recuperarContextoMKQA } from "../functions/_qa-context.js";

test("normaliza português, remove acentos, stopwords e duplicatas", () => {
  assert.deepEqual(normalizarTermosMKQA("O que foi a Revolução Francesa?"), ["revolucao", "francesa"]);
});

test("extrai termos relevantes de pedidos longos para consultar MKQA", () => {
  const query = 'Alfred, consulte sua base MKQA e responda: quem canta a música "Te amo como se não houvesse amanhã"? Informe o registro encontrado, a resposta, a fonte, a licença e se utilizou embeddings BGE-M3.';
  assert.deepEqual(normalizarTermosMKQA(query), ["canta", "amo", "houvesse", "amanha"]);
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

test("embeddings BGE-M3 reordenam candidatos por similaridade semântica", async () => {
  const rows = [
    { question: "Revolução Francesa", answer: "1789" },
    { question: "França", answer: "Revolução" },
  ];
  const ai = { async run(model, input) {
    assert.equal(model, "@cf/baai/bge-m3");
    assert.equal(input.text.length, 3);
    return { data: [[1, 0], [0, 1], [0.99, 0.1]] };
  } };
  const ranked = await rankearExemplosMKQA(rows, "Revolução Francesa", { ai, limit: 2 });
  assert.equal(ranked.semanticUsed, true);
  assert.equal(ranked.results[0].question, "França");
  assert.ok(ranked.results[0].semanticScore > ranked.results[1].semanticScore);
});

test("usa ranking lexical quando embeddings estão indisponíveis", async () => {
  const rows = [{ question: "Quem canta te amo como se não houvesse amanhã?", answer: "Chris Young" }];
  const ai = { async run() { throw new Error("limite diário"); } };
  const ranked = await rankearExemplosMKQA(rows, "Te amo como se não houvesse amanhã", { ai });
  assert.equal(ranked.semanticUsed, false);
  assert.equal(ranked.results[0].answer, "Chris Young");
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


test("registra auditoria explícita da consulta MKQA", async () => {
  const audits = [];
  const db = { prepare() {
    return { bind() { return { async all() { return { results: [
      { question: "Quem canta Te amo como se não houvesse amanhã?", answer: "Chris Young", source_url: "https://huggingface.co/datasets/apple/mkqa", license: "CC BY-SA 3.0" }
    ] }; } }; } };
  } };
  const context = await recuperarContextoMKQA(db, "quem canta te amo como se não houvesse amanhã", { onAudit: audit => audits.push(audit) });
  assert.match(context, /Chris Young/);
  assert.equal(audits.length, 1);
  assert.equal(audits[0].attempted, true);
  assert.equal(audits[0].status, "found");
  assert.equal(audits[0].matches, 1);
  assert.equal(audits[0].source, "https://huggingface.co/datasets/apple/mkqa");
});
