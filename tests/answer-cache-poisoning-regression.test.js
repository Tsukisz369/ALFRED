import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isSafeAnswerCacheEntry, isSafeAnswerCacheWrite } from "../functions/_answer-cache-policy.js";

test("fallbacks determinísticos e conversacionais nunca entram na memória", () => {
  for (const model of ["deterministic-research-synthesis", "local-conversation"]) {
    assert.equal(isSafeAnswerCacheWrite({ answer:"Resposta de fallback suficientemente longa.", model, provider:"cloudflare" }), false, model);
    assert.equal(isSafeAnswerCacheEntry({ answer:"Resposta antiga.", model, provider:"cloudflare" }), false, model);
  }
});

test("gravação rejeita fallback, provedores locais, erros HTTP e mensagens de contingência", () => {
  assert.equal(isSafeAnswerCacheWrite({ answer:"Resposta suficientemente longa.", model:"granite-4", provider:"cloudflare", fallback:true }), false);
  assert.equal(isSafeAnswerCacheWrite({ answer:"Resposta suficientemente longa.", model:"granite-4", provider:"local" }), false);
  assert.equal(isSafeAnswerCacheWrite({ answer:"Resposta suficientemente longa.", model:"granite-4", provider:"cloudflare", status:503 }), false);
  assert.equal(isSafeAnswerCacheWrite({ answer:"Os provedores de IA estão indisponíveis.", model:"granite-4", provider:"cloudflare" }), false);
  assert.equal(isSafeAnswerCacheWrite({ answer:"Resposta real e completa do modelo.", model:"@cf/ibm-granite/granite-4.0-h-micro", provider:"cloudflare" }), true);
});

test("cache corrompido é apagado no GET e o miss permite seguir o roteamento LLM", async () => {
  const api = await readFile(new URL("../functions/api/answers.js", import.meta.url), "utf8");
  assert.match(api, /SELECT question,answer,model,provider/);
  assert.match(api, /isSafeAnswerCacheEntry\(\{ answer:row\.answer, model:row\.model, provider:row\.provider/);
  assert.match(api, /DELETE FROM alfred_answer_cache WHERE user_id=\? AND question_hash=\?/);
  assert.match(api, /return json\(\{ hit:false, discarded:true \}\)/);
  const frontend = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(frontend, /consultarRespostaArmazenada/);
  assert.match(frontend, /if \(respostaArmazenada\)/);
  assert.match(frontend, /if \(!resposta\)/);
});

test("request parsing de chat não referencia identityNow e preserva prompt dinâmico", async () => {
  const chat = await readFile(new URL("../functions/api/chat.js", import.meta.url), "utf8");
  const identity = await readFile(new URL("../functions/_identity-core.js", import.meta.url), "utf8");
  assert.doesNotMatch(chat, /\bidentityNow\b/);
  assert.doesNotMatch(identity, /Response Guard|guardFastPathResponse|buildGuardedResponse|fastPathGuard/i);
  assert.match(chat, /buildIdentitySystemPrompt\(identityProfile, identityLocale\)/);
});
