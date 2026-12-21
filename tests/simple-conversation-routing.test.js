import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isSimpleConversationalMessage } from "../functions/_trivial-message.js";

test("detecta conversa curta sem classificar pedidos técnicos como small talk", () => {
  for (const phrase of ["Olá alfred, como se sente", "Porque?", "como solucionar isso?", "Como está seu funcionamento hoje, em uma frase?"]) {
    assert.equal(isSimpleConversationalMessage(phrase), true, phrase);
  }
  assert.equal(isSimpleConversationalMessage("Como corrigir um erro no Worker?"), false);
  assert.equal(isSimpleConversationalMessage("Pesquise fontes acadêmicas sobre o tema."), false);
  assert.equal(isSimpleConversationalMessage("Fontes acadêmicas sobre resistência"), false);
});

test("backend compacta prompt e desativa MKQA/ferramentas em conversa simples", async () => {
  const chat = await readFile(new URL("../functions/api/chat.js", import.meta.url), "utf8");
  assert.match(chat, /isSimpleConversationalMessage\(mensagemAtual\)/);
  assert.match(chat, /Conversa breve: recuperação de dataset não acrescentaria valor/);
  assert.match(chat, /Você é Alfred, mordomo polido do Senhor\/Patrão Kim/);
  assert.match(chat, /const ferramentasDesativadas = mensagemConversacionalSimples/);
});

test("frontend não injeta memória/base/datasets em conversa simples", async () => {
  const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(html, /const conversaSimples = !imagem && ehConversaSimples/);
  assert.match(html, /!mensagemTrivial && !conversaSimples && !imagem/);
  assert.match(html, /simpleConversation: conversaSimples/);
  assert.match(html, /skipMKQA: tentados\.size > 1 \|\| opcoes\.simpleConversation === true/);
  assert.match(html, /opcoes\.simpleConversation !== true && \/\\b\(alfred/);
});

test("resposta cacheada NLU é validada e descartada no backend", async () => {
  const api = await readFile(new URL("../functions/api/answers.js", import.meta.url), "utf8");
  assert.match(api, /isSafeAnswerCacheEntry/);
  assert.match(api, /DELETE FROM alfred_answer_cache/);
  assert.match(api, /isSafeAnswerCacheWrite/);
});
