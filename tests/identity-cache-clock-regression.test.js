import test from "node:test";
import assert from "node:assert/strict";
import { isAnswerCacheQuestionRestricted, isSafeAnswerCacheEntry, isSafeAnswerCacheWrite } from "../functions/_answer-cache-policy.js";
import { buildIdentitySystemPrompt } from "../functions/_identity-core.js";

test("identity, greetings and temporal questions bypass answer cache", () => {
  for (const q of ["Quem sou eu?", "Quem é você?", "Me fale sobre você", "QUAL É O MEU NOME?", "Como me chamo?", "Me conhece?", "O que você sabe sobre mim?", "Who am I?", "What is my name?", "Bom dia", "Boa tarde", "Boa noite", "Como está hoje?", "Que horas são?", "Que dia é hoje?"]) {
    assert.equal(isAnswerCacheQuestionRestricted(q), true, q);
    assert.equal(isSafeAnswerCacheWrite({ question:q, answer:"Resposta válida e longa o suficiente.", model:"granite-4", provider:"cloudflare" }), false, q);
  }
  assert.equal(isAnswerCacheQuestionRestricted("Explique a Revolução Francesa"), false);
});

test("generic identity refusals cannot be cached", () => {
  for (const answer of ["Você é o usuário que está interagindo comigo.", "Não tenho acesso a informações pessoais sobre você."]) {
    assert.equal(isSafeAnswerCacheEntry({ question:"Pergunta comum", answer, model:"granite-4", provider:"cloudflare" }), false);
  }
});

test("identity prompt includes preferred name, persona and an explicit local timestamp", () => {
  const prompt = buildIdentitySystemPrompt({ name:"Kim Pierre", preferredName:"", timezone:"America/Bahia" }, "pt-BR", { now:new Date("2026-12-26T04:12:00.000Z"), timezone:"America/Bahia" });
  assert.match(prompt, /Kim Pierre/);
  assert.match(prompt, /Alfred Pennyworth/);
  assert.match(prompt, /01:12:00/);
  assert.match(prompt, /America\/Bahia/);
});
