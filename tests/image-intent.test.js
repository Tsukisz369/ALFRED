import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
const match = html.match(/function ehPedidoDeGeracaoDeImagem\(texto\) \{[\s\S]*?\n\}/);
assert.ok(match, "detector de intenção de imagem encontrado");
const detectar = new Function(match[0] + "; return ehPedidoDeGeracaoDeImagem;")();

test("não confunde menções a fotografia em questionários com pedidos de gerar imagem", () => {
  const questionario = [
    "13. A Revolução Francesa foi exclusivamente uma revolução burguesa? Discuta.",
    "22. Uma fotografia pode ser considerada uma fonte histórica? Quais são suas limitações?",
    "49. Crie uma proposta de projeto de pesquisa histórica sobre o cangaço na Bahia.",
    "50. Escreva um pequeno discurso sobre educação pública."
  ].join("\n");
  assert.equal(detectar(questionario), false);
});

test("reconhece pedidos explícitos de geração de imagem", () => {
  assert.equal(detectar("Gere uma imagem de uma cidade futurista."), true);
  assert.equal(detectar("Por favor, crie uma ilustração de um castelo medieval."), true);
  assert.equal(detectar("Quero uma foto de uma floresta à noite."), true);
});

test("não ativa geração de imagem quando ação e formato aparecem em frases diferentes", () => {
  assert.equal(detectar("Crie uma proposta de pesquisa. Uma fotografia pode ser uma fonte histórica?"), false);
});
