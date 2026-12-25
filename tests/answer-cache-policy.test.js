import test from "node:test";
import assert from "node:assert/strict";
import { isSafeAnswerCacheEntry, isSafeAnswerCacheWrite } from "../functions/_answer-cache-policy.js";

test("cache descarta resposta NLU quando o modo estrito não foi autorizado", () => {
  const answer = "O perfil Restrito / Algorítmico não encontrou uma regra ou intenção treinada com confiança suficiente.";
  assert.equal(isSafeAnswerCacheEntry({ answer, model:"alfred-nlu-tfidf-v1", provider:"cloudflare" }), false);
  assert.equal(isSafeAnswerCacheEntry({ answer, model:"cloudflare-granite", provider:"cloudflare" }), false);
  assert.equal(isSafeAnswerCacheEntry({ answer, model:"cloudflare-granite", provider:"cloudflare" }, { allowStrictNlu:true }), true);
});

test("cache nunca grava respostas rules/NLU, fallback ou erro", () => {
  assert.equal(isSafeAnswerCacheWrite({ answer:"resposta determinística", provider:"rules", model:"alfred-nlu-tfidf-v1" }), false);
  assert.equal(isSafeAnswerCacheWrite({ answer:"resposta", provider:"cloudflare", model:"alfred-nlu-tfidf-v1" }), false);
  assert.equal(isSafeAnswerCacheWrite({ answer:"resposta válida", provider:"cloudflare", model:"granite", fallback:true }), false);
  assert.equal(isSafeAnswerCacheWrite({ answer:"Os provedores de IA estão indisponíveis.", provider:"cloudflare", model:"granite" }), false);
});

test("cache preserva respostas generativas válidas", () => {
  assert.equal(isSafeAnswerCacheWrite({ answer:"Olá, senhor. Estou à disposição.", provider:"cloudflare", model:"@cf/ibm-granite/granite-4.0-h-micro" }), true);
});
