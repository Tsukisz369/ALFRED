import test from "node:test";
import assert from "node:assert/strict";
import {
  buildIdentitySystemPrompt,
  buildContextualGreeting,
  guardFastPathResponse,
} from "../functions/_identity-core.js";

const now = new Date("2026-12-25T12:00:00.000Z");
const names = ["Ana Clara", "João Pedro", "Carlos Eduardo", "Maria José", "K. P."];

test("multi-user names preserve every character and uppercase letter in prompt and greeting", () => {
  for (const name of names) {
    const profile = { name, preferredName: name, timezone: "America/Bahia" };
    const prompt = buildIdentitySystemPrompt(profile, "pt-BR", now);
    const greeting = buildContextualGreeting(profile, "pt-BR", now);
    assert.ok(prompt.includes(name), `system prompt lost profile name: ${name}`);
    assert.ok(greeting.includes(name), `greeting lost profile name: ${name}`);
    const response = `A solicitação de ${name} foi recebida.`;
    assert.equal(guardFastPathResponse(response, profile, "pt-BR", now).text, response);
  }
});

test("empty profile uses a neutral fallback and never inserts another user's name", () => {
  const profile = { name: "", preferredName: "", displayName: "" };
  const prompt = buildIdentitySystemPrompt(profile, "pt-BR", now);
  const greeting = buildContextualGreeting(profile, "pt-BR", now);
  assert.match(prompt, /Senhor/);
  assert.match(greeting, /Senhor/);
  for (const name of names) {
    assert.equal(prompt.includes(name), false);
    assert.equal(greeting.includes(name), false);
  }
});

test("Response Guard repairs leading-character loss without hardcoding a user identity", () => {
  const profile = { name: "Kim Pierre" };
  const damaged = "Bom dia, Senhor im ierre.";
  const guarded = guardFastPathResponse(damaged, profile, "pt-BR", now);
  assert.equal(guarded.text, "Bom dia, Senhor Kim Pierre.");
  assert.equal(guarded.intercepted, false);
});

test("Response Guard preserves complete multi-user names after model output", () => {
  for (const name of names) {
    const profile = { name };
    const response = `Bom dia, Senhor ${name}.`;
    assert.equal(guardFastPathResponse(response, profile, "pt-BR", now).text, response);
  }
});
