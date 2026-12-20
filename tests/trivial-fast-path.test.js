import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isTrivialConversationMessage } from "../functions/_trivial-message.js";

test("recognizes only short conversational greetings and thanks", () => {
  for (const value of ["olá", "Oi!", "bom dia", "boa tarde", "boa noite", "tudo bem?", "obrigado", "valeu"]) {
    assert.equal(isTrivialConversationMessage(value), true, value);
  }
});

test("does not classify questions, instructions, or long messages as trivial", () => {
  for (const value of ["olá, como funciona o Cloudflare?", "pesquise fontes acadêmicas", "me ajude com isso", "oi\npreciso de ajuda", "a".repeat(65)]) {
    assert.equal(isTrivialConversationMessage(value), false, value);
  }
});

test("backend fast path trims history, skips MKQA and disables tool execution", async () => {
  const source = await readFile(new URL("../functions/api/chat.js", import.meta.url), "utf8");
  assert.match(source, /mensagensParaProvedor = mensagemTrivial/);
  assert.match(source, /skipped_trivial_message/);
  assert.match(source, /toolContext: ferramentasDesativadas \? null/);
  assert.match(source, /tools: ferramentasDesativadas \? \[\]/);
  assert.match(source, /const systemPromptEfetivo = mensagemTrivial/);
  assert.match(source, /reservarCotaGroq\(env\.DB, model, mensagensParaProvedor/);
});

test("frontend fast path bypasses memory, local knowledge, web research and ensemble", async () => {
  const source = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(source, /const mensagemTrivial = !imagem && !modo && ehMensagemTrivial\(texto\)/);
  assert.match(source, /if \(!mensagemTrivial && !imagem && !\["imagem","github","conselho","busca","navegador"\]/);
  assert.match(source, /!mensagemTrivial && \(perfilCognitivo === "ensemble" \|\| \(pref === "auto"/);
  assert.match(source, /mensagensParaResposta = mensagemTrivial/);
});

test("trace de provedor distingue total, tokens de entrada e tokens de saída quando disponíveis", async () => {
  const source = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(source, /const usoTokens = dados\.usage \|\| \{\}/);
  assert.match(source, /usoTokens\.promptTokens/);
  assert.match(source, /usoTokens\.completionTokens/);
  assert.match(source, /tokens informados:/);
});
