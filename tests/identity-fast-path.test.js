import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  buildIdentitySystemPrompt,
  guardFastPathResponse,
  isGenericRoboticResponse,
} from "../functions/_identity-core.js";

const profile = { name: "Kim Pierre", timezone: "America/Bahia" };
const dawn = new Date("2026-12-25T07:05:00.000Z"); // 04:05 in Bahia

test("Identity Core always carries persona, treatment, locale and local day period", () => {
  const prompt = buildIdentitySystemPrompt(profile, "pt-BR", dawn);
  assert.match(prompt, /ALFRED/);
  assert.match(prompt, /mordomo britânico elegante/i);
  assert.match(prompt, /Senhor Kim/);
  assert.match(prompt, /português brasileiro/);
  assert.match(prompt, /04:05/);
  assert.match(prompt, /madrugada/);
  assert.match(prompt, /Bem-vindo\. Como posso auxiliar\?/);
  assert.match(prompt, /Como posso ajudar hoje\?/);
  assert.match(prompt, /Olá! Em que posso ser útil\?/);
});

test("Identity Core respects English and Spanish locale and period", () => {
  const english = buildIdentitySystemPrompt({ ...profile, timezone: "America/New_York" }, "en", new Date("2026-12-25T09:05:00Z"));
  const spanish = buildIdentitySystemPrompt(profile, "es", dawn);
  assert.match(english, /Required language: English/);
  assert.match(english, /Sir Kim/);
  assert.match(english, /early morning/);
  assert.match(english, /04:05/);
  assert.match(spanish, /Idioma obligatorio: español/);
  assert.match(spanish, /Señor Kim/);
  assert.match(spanish, /madrugada/);
});

test("Response Guard intercepts forbidden generic greeting and restores contextual persona", () => {
  const generic = "Bem-vindo. Como posso auxiliar?";
  assert.equal(isGenericRoboticResponse(generic), true);
  const guarded = guardFastPathResponse(generic, profile, "pt-BR", dawn);
  assert.equal(guarded.intercepted, true);
  assert.equal(guarded.reason, "generic_greeting_replaced");
  assert.equal(guarded.text, "Boa madrugada, Senhor Kim. Às suas ordens.");
});

test("Response Guard catches Portuguese, English and Spanish generic variants", () => {
  for (const response of [
    "Como posso ajudar hoje?",
    "Olá! Em que posso ser útil?",
    "Welcome. How may I assist?",
    "How can I help you today?",
    "Bienvenido. ¿En qué puedo ayudarle?",
    "¿Cómo puedo ayudarte hoy?",
  ]) assert.equal(isGenericRoboticResponse(response), true, response);
});

test("Response Guard preserves a contextual, non-generic answer", () => {
  const response = "Boa madrugada, Senhor Kim. A Mansão está tranquila.";
  assert.deepEqual(guardFastPathResponse(response, profile, "pt", dawn), {
    text: response, intercepted: false, reason: null,
  });
});

test("chat route injects the mandatory Identity Core and guards every fast response", async () => {
  const source = await readFile(new URL("../functions/api/chat.js", import.meta.url), "utf8");
  assert.match(source, /buildIdentitySystemPrompt/);
  assert.match(source, /const systemPromptEfetivo = identitySystemPrompt/);
  assert.match(source, /guardFastPathResponse\(responseBeforeGuard, identityProfile, identityLocale, identityNow\)/);
  assert.match(source, /guardFastPathResponse\(text, identityProfile, identityLocale, identityNow\)/);
  assert.match(source, /logicalAlias !== "fast"/);
});

test("processing telemetry is collapsed by default, deduplicated and uses shell v40", async () => {
  const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  const worker = await readFile(new URL("../public/service-worker.js", import.meta.url), "utf8");
  assert.match(html, /<details class="resumo-pensamento" data-default-collapsed="true"/);
  assert.match(html, /const etapasRastreio = msg\.thinkingTrace\.filter/);
  assert.match(html, /service-worker\.js\?v=40/);
  assert.match(worker, /alfred-shell-v40/);
});
