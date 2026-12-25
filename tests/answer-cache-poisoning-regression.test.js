import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isSafeAnswerCacheEntry, isSafeAnswerCacheWrite } from "../functions/_answer-cache-policy.js";
import { discardUnsafeCachedAnswer } from "../functions/api/answers.js";

test("deterministic-research-synthesis e local-conversation nunca são gravados", () => {
  for (const model of ["deterministic-research-synthesis", "local-conversation"]) {
    assert.equal(isSafeAnswerCacheWrite({ answer:"Resposta de fallback suficientemente longa.", model, provider:"cloudflare" }), false, model);
    assert.equal(isSafeAnswerCacheEntry({ answer:"Resposta antiga.", model, provider:"cloudflare" }), false, model);
  }
});

test("gravação rejeita fallback, provedores locais, erros HTTP e mensagens de contingência", () => {
  assert.equal(isSafeAnswerCacheWrite({ answer:"Resposta suficientemente longa.", model:"granite-4", provider:"cloudflare", fallback:true }), false);
  assert.equal(isSafeAnswerCacheWrite({ answer:"Resposta suficientemente longa.", model:"granite-4", provider:"local" }), false);
  assert.equal(isSafeAnswerCacheWrite({ answer:"Resposta suficientemente longa.", model:"granite-4", provider:"unknown-provider" }), false);
  assert.equal(isSafeAnswerCacheWrite({ answer:"Resposta suficientemente longa.", model:"granite-4", provider:"cloudflare", status:503 }), false);
  assert.equal(isSafeAnswerCacheWrite({ answer:"Os provedores de IA estão indisponíveis.", model:"granite-4", provider:"cloudflare" }), false);
  assert.equal(isSafeAnswerCacheWrite({ answer:"Resposta real e completa do modelo.", model:"@cf/ibm-granite/granite-4.0-h-micro", provider:"cloudflare" }), true);
});

test("entrada envenenada preexistente é descartada e removida do D1", async () => {
  const calls = [];
  const db = { prepare(sql) { calls.push(sql); return { bind(...args) { calls.push(args); return { run: async () => { calls.push("deleted"); } }; } }; } };
  const poisoned = { answer:"8 exemplos de entrevista...", model:"deterministic-research-synthesis", provider:"cloudflare" };
  assert.equal(await discardUnsafeCachedAnswer(db, "user-1", "hash-1", poisoned), true);
  assert.equal(calls[0], "DELETE FROM alfred_answer_cache WHERE user_id=? AND question_hash=?");
  assert.deepEqual(calls[1], ["user-1", "hash-1"]);
  assert.equal(calls[2], "deleted");
  assert.equal(await discardUnsafeCachedAnswer(db, "user-1", "hash-2", {answer:"Resposta válida.",model:"granite-4",provider:"cloudflare"}), false);
});

test("cache miss após descarte continua até chamar o backend LLM", async () => {
  const frontend = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(frontend, /respostaMemoria = await consultarRespostaArmazenada\(texto, allowStrictNlu\)/);
  assert.match(frontend, /else \{\s*const mensagensParaResposta = mensagemTrivial/);
  assert.match(frontend, /resposta = await chamarBackend\(mensagensParaResposta, infoModelo, contextoBusca/);
});

test("request parsing de chat não referencia identityNow", async () => {
  const chat = await readFile(new URL("../functions/api/chat.js", import.meta.url), "utf8");
  assert.doesNotMatch(chat, /\bidentityNow\b/);
  assert.match(chat, /buildIdentitySystemPrompt\(identityProfile, identityLocale\)/);
});
