import test from "node:test";
import assert from "node:assert/strict";
import {
  buildContextualGreeting,
  buildIdentitySystemPrompt,
  guardFastPathResponse,
  isGenericRoboticResponse,
  isStrictGreetingMessage,
} from "../functions/_identity-core.js";

const now = new Date("2026-12-25T12:00:00.000Z");
const names = ["Ana Clara", "João Pedro", "Maria José", "Carlos Eduardo", "K. P."];

test("normal questions and substantive answers are never hijacked by Response Guard", () => {
  const question = '"Senhor im ierre."? pq vc cortou? deveria preservar meu nome';
  const modelAnswer = "O nome foi corrompido na sanitização do perfil; vou preservar os caracteres originais.";
  assert.equal(isStrictGreetingMessage(question), false);
  assert.deepEqual(guardFastPathResponse(modelAnswer, { name: "Ana Clara" }, "pt-BR", now, question), {
    text: modelAnswer, intercepted: false, reason: null,
  });
  const answerContainingGreeting = "Bom dia é apenas uma expressão citada; Senhor é um tratamento, não uma saudação isolada.";
  assert.equal(guardFastPathResponse(answerContainingGreeting, {}, "pt-BR", now, question).text, answerContainingGreeting);
});

test("name formatting preserves complete names, punctuation, spaces and capitalization", () => {
  for (const name of names) {
    const profile = { name, preferredName: name };
    const prompt = buildIdentitySystemPrompt(profile, "pt-BR", now);
    const greeting = buildContextualGreeting(profile, "pt-BR", now);
    assert.ok(prompt.includes(name), `system prompt truncated ${name}`);
    assert.ok(greeting.includes(name), `greeting truncated ${name}`);
  }
  const emptyPrompt = buildIdentitySystemPrompt({ name: "", preferredName: "" }, "pt-BR", now);
  const emptyGreeting = buildContextualGreeting({ name: "", preferredName: "" }, "pt-BR", now);
  assert.match(emptyPrompt, /Senhor/);
  assert.match(emptyGreeting, /Senhor/);
  for (const name of names) {
    assert.equal(emptyPrompt.includes(name), false);
    assert.equal(emptyGreeting.includes(name), false);
  }
});

test("only a pure greeting plus a complete boilerplate answer may be replaced", () => {
  const profile = { name: "Ana Clara" };
  assert.equal(isStrictGreetingMessage("Olá"), true);
  assert.equal(isStrictGreetingMessage("Olá, como funciona o Cloudflare?"), false);
  assert.equal(isGenericRoboticResponse("Bom dia. Como posso auxiliar você hoje?"), true);
  assert.equal(isGenericRoboticResponse("Bom dia, a resposta técnica é 42."), false);
  assert.equal(isGenericRoboticResponse("Olá! Como você está?"), false);
  const guarded = guardFastPathResponse("Bom dia. Como posso auxiliar você hoje?", profile, "pt-BR", now, "Olá");
  assert.equal(guarded.intercepted, true);
  assert.ok(guarded.text.includes("Ana Clara"));
  assert.doesNotMatch(guarded.text, /Gotham|\b\d{1,2}:\d{2}\b/i);
});

test("Response Guard leaves a robotic phrase untouched when the input was not a pure greeting", () => {
  const response = "Bom dia. Como posso auxiliar você hoje?";
  const question = "Senhor, por que o sistema cortou meu nome?";
  const guarded = guardFastPathResponse(response, { name: "Carlos Eduardo" }, "pt-BR", now, question);
  assert.deepEqual(guarded, { text: response, intercepted: false, reason: null });
});
