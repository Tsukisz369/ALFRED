import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");

test("remove o painel transitório Acompanhar atividade", () => {
  assert.doesNotMatch(html, /atividade-raciocinio|Acompanhar atividade/);
  assert.doesNotMatch(html, /atividade-etapas|atividade-etapa/);
});

test("preserva um único resumo final de processamento por mensagem", () => {
  assert.match(html, /class="resumo-pensamento"/);
  assert.match(html, /Processado em /);
  assert.match(html, /thinkingTrace/);
  assert.match(html, /thinkingDurationMs/);
});

test("eventos operacionais são guardados sem renderizar um painel ao vivo", () => {
  const start = html.indexOf("function registrarEventoProcessamento");
  const end = html.indexOf("function registrarDuracaoProcessamento", start);
  assert.ok(start >= 0 && end > start);
  const recorder = html.slice(start, end);
  assert.match(recorder, /_thinkingTrace\.push/);
  assert.doesNotMatch(recorder, /document\.createElement|querySelector\(\"\.atividade/);
});

test("a duração do processamento é mantida sem painel interativo duplicado", () => {
  const start = html.indexOf("function registrarDuracaoProcessamento");
  const end = html.indexOf("function adicionarPensando", start);
  const fn = html.slice(start, end);
  assert.match(fn, /Processado em /);
  assert.match(fn, /clearInterval/);
  assert.doesNotMatch(fn, /atividade-raciocinio|atividade-resumo/);
});
