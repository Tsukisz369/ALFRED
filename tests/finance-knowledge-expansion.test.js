import test from "node:test";
import assert from "node:assert/strict";
import { KNOWLEDGE_BASE, searchKnowledge } from "../functions/_knowledge-base.js";
import { readFile } from "node:fs/promises";

test("biblioteca amplia conteúdo de finanças, economia e gestão empresarial", () => {
  assert.ok(KNOWLEDGE_BASE.length >= 80);
  for (const id of [
    "personal-finance-operating-system",
    "time-value-compound-interest",
    "brazil-fixed-income-and-credit",
    "portfolio-theory-and-risk",
    "valuation-models",
    "financial-statements-accounting",
    "business-cash-flow-working-capital",
    "enterprise-risk-governance-controls",
    "economics-schools-and-models",
    "macroeconomic-analysis-framework",
    "history-method-source-criticism",
    "sociology-theories-methods",
    "philosophy-method-argument",
    "business-management-operating-system"
  ]) assert.ok(KNOWLEDGE_BASE.some(item => item.id === id), "artigo ausente: " + id);
});

test("recuperação encontra modelos financeiros e conceitos de humanidades", () => {
  assert.ok(searchKnowledge("juros compostos valor futuro inflação").some(x => x.id === "time-value-compound-interest"));
  assert.ok(searchKnowledge("Markowitz carteira diversificação correlação risco").some(x => x.id === "portfolio-theory-and-risk"));
  assert.ok(searchKnowledge("fluxo de caixa capital de giro tesouraria empresa").some(x => x.id === "business-cash-flow-working-capital"));
  assert.ok(searchKnowledge("historiografia crítica documental fonte primária").some(x => x.id === "history-method-source-criticism"));
  assert.ok(searchKnowledge("Weber Durkheim Marx sociologia teorias").some(x => x.id === "sociology-theories-methods"));
  assert.ok(searchKnowledge("filosofia lógica premissas argumentos conclusão").some(x => x.id === "philosophy-method-argument"));
});

test("catálogo de fontes informa licenças e a política de ingestão proíbe espelhamento sem permissão", async () => {
  const catalog = JSON.parse(await readFile(new URL("../knowledge/corpus-catalog.json", import.meta.url), "utf8"));
  const policy = await readFile(new URL("../knowledge/ingestion-policy.md", import.meta.url), "utf8");
  assert.ok(catalog.collections.some(x => x.id === "personal-finance-brazil"));
  assert.ok(catalog.collections.some(x => x.id === "open-macro-global-data"));
  assert.match(policy, /Não espelhar acervos inteiros/);
  assert.match(policy, /licença exata/);
});
