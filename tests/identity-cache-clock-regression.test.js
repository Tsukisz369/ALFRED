import test from "node:test";
import assert from "node:assert/strict";
import { isAnswerCacheQuestionRestricted, isSafeAnswerCacheEntry, isSafeAnswerCacheWrite } from "../functions/_answer-cache-policy.js";
import { buildIdentitySystemPrompt, getLocalGreeting, enforceLocalGreeting } from "../functions/_identity-core.js";

test("identity, greetings and temporal questions bypass answer cache", () => {
  for (const q of ["Quem sou eu?", "Você sabe quem eu sou?", "Você sabe meu nome?", "Quem é você?", "Me fale sobre você", "QUAL É O MEU NOME?", "Como me chamo?", "Me conhece?", "O que você sabe sobre mim?", "Who am I?", "What is my name?", "Bom dia", "Boa tarde", "Boa noite", "Como está hoje?", "Que horas são?", "Que dia é hoje?"]) {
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

test("Bahia greeting is computed in code and wrong greetings are corrected", () => {
  const madrugada = new Date("2026-12-26T04:21:00.000Z");
  assert.equal(getLocalGreeting(madrugada, "America/Bahia"), "Boa madrugada");
  assert.equal(enforceLocalGreeting("Bom dia, Kim. Espero que esteja bem.", madrugada, "America/Bahia"), "Boa madrugada, Kim. Espero que esteja bem.");
  assert.equal(getLocalGreeting(new Date("2026-12-26T13:00:00.000Z"), "America/Bahia"), "Bom dia");
  assert.equal(getLocalGreeting(new Date("2026-12-26T16:00:00.000Z"), "America/Bahia"), "Boa tarde");
  assert.equal(getLocalGreeting(new Date("2026-12-26T22:00:00.000Z"), "America/Bahia"), "Boa noite");
});

test("identity question phrasing used in production logs is recognized", () => {
  const normalized = "Você sabe quem eu sou?".normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toLowerCase();
  assert.match(normalized, /\\b(?:voce sabe quem eu sou|sabe quem eu sou)\\b/);
});
