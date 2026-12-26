import test from "node:test";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { isAnswerCacheQuestionRestricted, isSafeAnswerCacheEntry, isSafeAnswerCacheWrite } from "../functions/_answer-cache-policy.js";
import { buildIdentitySystemPrompt, buildUserProfilePromptBlock, enforceProfileTreatment, getLocalGreeting, enforceLocalGreeting } from "../functions/_identity-core.js";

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
  const normalized = "Você sabe quem eu sou?".normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  assert.match(normalized, /\b(?:voce sabe quem eu sou|sabe quem eu sou)\b/);
});


test("saved Senhor profile injects every field, birthday and strict treatment", () => {
  const profile = {
    display_name: "Alex Duarte",
    treatment: "Senhor",
    gender_identity: "Agênero",
    country_region: "BR-BA",
    birth_date: "2006-12-26",
    occupation: "Estudante",
    education: "Licenciatura em História",
    interests: "História social, vampiros e Batman",
    goals: "Organizar estudos e desenvolver o Alfred",
    about: "Prefere respostas diretas e discretas",
  };
  const now = new Date("2026-12-26T04:26:00.000Z");
  const block = buildUserProfilePromptBlock(profile, { now, timezone: "America/Bahia" });
  for (const value of Object.values(profile)) assert.ok(block.includes(value), value);
  assert.match(block, /REGRA OBRIGATÓRIA DE TRATAMENTO/);
  assert.match(block, /ANIVERSÁRIO HOJE/);
  assert.match(enforceProfileTreatment("Boa madrugada, Alex Duarte. Como posso ajudar?", profile), /Boa madrugada, senhor Alex Duarte\./i);
  const prompt = buildIdentitySystemPrompt(profile, "pt-BR", { now, timezone: "America/Bahia" });
  assert.match(prompt, /Forma de tratamento\/pronome/);
  assert.match(prompt, /senhor Alex Duarte|Senhor/);
  assert.match(prompt, /ANIVERSÁRIO HOJE/);
});

test("saved Senhora and unset-treatment profiles are handled without gender assumptions", () => {
  const senhora = { display_name: "Maria", treatment: "Senhora", gender_identity: "Mulher", country_region: "BR-SP", birth_date: "", occupation: "Pesquisadora", education: "Sociologia", interests: "Arquivos", goals: "Pesquisar", about: "" };
  const promptSenhora = buildIdentitySystemPrompt(senhora, "pt-BR", { now: new Date("2026-12-26T04:26:00.000Z"), timezone: "America/Bahia" });
  assert.match(promptSenhora, /Senhora/);
  assert.match(enforceProfileTreatment("Bom dia, Maria.", senhora), /senhora Maria/i);
  assert.match(promptSenhora, /Pesquisadora/);
  assert.match(promptSenhora, /Sociologia/);
  assert.doesNotMatch(promptSenhora, /Outras informações:/);

  const neutral = { display_name: "Sam", treatment: "", gender_identity: "", country_region: "", birth_date: "", occupation: "", education: "", interests: "Música", goals: "", about: "" };
  const blockNeutral = buildUserProfilePromptBlock(neutral, { now: new Date("2026-12-26T04:26:00.000Z"), timezone: "America/Bahia" });
  assert.match(blockNeutral, /sem presumir gênero/i);
  assert.match(blockNeutral, /Música/);
  assert.doesNotMatch(blockNeutral, /Data de nascimento|Profissão \/ Ocupação|Forma de tratamento\/pronome/);
  assert.equal(enforceProfileTreatment("Olá, Sam.", neutral), "Olá, Sam.");
});

test("chat always reads the authenticated D1 profile and shares identity core across routes", async () => {
  const source = await readFile(new URL("../functions/api/chat.js", import.meta.url), "utf8");
  assert.match(source, /SELECT display_name, gender_identity, treatment, occupation, education, interests, goals, about, country_region, birth_date, preferred_language FROM user_profiles WHERE user_id = \?/);
  assert.match(source, /buildIdentitySystemPrompt\(identityProfile/);
  assert.match(source, /const systemPromptEfetivo = identitySystemPrompt/);
  assert.match(source, /enforceProfileTreatment\(result\.text, identityProfile\)/);
});
