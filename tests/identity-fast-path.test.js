import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  buildIdentitySystemPrompt,
  guardFastPathResponse,
  isGenericRoboticResponse,
} from "../functions/_identity-core.js";

const profile = { name: "Kim Pierre", timezone: "America/Bahia" };
const dawn = new Date("2026-12-25T07:43:00.000Z"); // 04:43 in Bahia

test("Pennyworth clause is explicit, immutable and includes critical intelligence", () => {
  const prompt = buildIdentitySystemPrompt(profile, "pt-BR", dawn);
  assert.match(prompt, /CLÁUSULA PÉTREA — ALFRED PENNYWORTH/);
  assert.match(prompt, /Mansão Wayne/);
  assert.match(prompt, /ironia\/humor seco cirúrgico/);
  assert.match(prompt, /Zero bajulação/);
  assert.match(prompt, /falhas lógicas ou técnicas/);
  assert.match(prompt, /100% das rotas/);
  assert.match(prompt, /Fast Path/);
  assert.match(prompt, /04:43/);
  assert.match(prompt, /Patrão Kim/);
  assert.match(prompt, /Quatro e quarenta e três da manhã/);
});

test("Identity Core respects English and Spanish locale and configured treatment", () => {
  const english = buildIdentitySystemPrompt({ ...profile, timezone: "America/New_York", formOfAddress: "Mr Pierre" }, "en", new Date("2026-12-25T09:05:00Z"));
  const spanish = buildIdentitySystemPrompt(profile, "es", dawn);
  assert.match(english, /UNALTERABLE CLAUSE — ALFRED PENNYWORTH/);
  assert.match(english, /Required language: English/);
  assert.match(english, /Mr Pierre/);
  assert.match(english, /04:05/);
  assert.match(spanish, /CLÁUSULA INVIOLABLE — ALFRED PENNYWORTH/);
  assert.match(spanish, /Idioma obligatorio: español/);
});

test("Response Guard replaces generic greetings with the contextual 04:43 Pennyworth response", () => {
  const generic = "Bem-vindo. Como posso auxiliar?";
  assert.equal(isGenericRoboticResponse(generic), true);
  const guarded = guardFastPathResponse(generic, profile, "pt-BR", dawn);
  assert.equal(guarded.intercepted, true);
  assert.equal(guarded.reason, "generic_greeting_replaced");
  assert.equal(guarded.text, "Quatro e quarenta e três da manhã, Patrão Kim. Ou estamos diante de uma emergência em Gotham, ou o senhor decidiu declarar guerra ao próprio ciclo circadiano. Em que posso servi-lo?");
});

test("Response Guard catches generic Portuguese, English and Spanish openings", () => {
  for (const response of [
    "Como posso ajudar hoje?",
    "Em que posso ajudar?",
    "Olá! Como você está?",
    "Olá! Em que posso ser útil?",
    "Welcome. How may I assist?",
    "How can I help you today?",
    "Bienvenido. ¿En qué puedo ayudarle?",
    "¿Cómo puedo ayudarte hoy?",
  ]) assert.equal(isGenericRoboticResponse(response), true, response);
});

test("Response Guard preserves substantive contextual answers", () => {
  const response = "Senhor, o plano falha porque a credencial expira antes da chamada. Sugiro renovar o token no servidor.";
  assert.deepEqual(guardFastPathResponse(response, profile, "pt", dawn), {
    text: response, intercepted: false, reason: null,
  });
});

test("chat route injects Identity Core and applies Response Guard to every provider route", async () => {
  const source = await readFile(new URL("../functions/api/chat.js", import.meta.url), "utf8");
  assert.match(source, /const identitySystemPrompt = buildIdentitySystemPrompt/);
  assert.match(source, /const systemPromptEfetivo = identitySystemPrompt \+ "\\n\\n" \+ routeInstructions/);
  assert.match(source, /const guardedResponse = guardFastPathResponse\(responseBeforeGuard, identityProfile, identityLocale, identityNow\)/);
  assert.doesNotMatch(source, /logicalAlias === "fast"\s*\?\s*guardFastPathResponse/);
  assert.match(source, /guardFastPathResponse\(text, identityProfile, identityLocale, identityNow\)/);
});

test("voice controls are inside the composer and no floating voice pills are created", async () => {
  const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  const voice = await readFile(new URL("../public/voice-stream.js", import.meta.url), "utf8");
  assert.match(html, /<div class="composer-acoes">[\s\S]*id="btn-microfone"[\s\S]*id="btn-enviar"/);
  assert.match(voice, /querySelector\("#composer \.composer-acoes"\)/);
  assert.match(voice, /insertBefore\(speaker/);
  assert.match(voice, /aria-label/);
  assert.match(voice, /aria-pressed/);
  assert.doesNotMatch(voice, /position:\s*"fixed"|document\.body\.append|alfred-voice-stream-mic|textContent\s*=\s*"Voz: desligada"|textContent\s*=\s*"Ouvir"/);
});

test("service worker cache and script references advance to v41", async () => {
  const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  const worker = await readFile(new URL("../public/service-worker.js", import.meta.url), "utf8");
  assert.match(html, /service-worker\.js\?v=41/);
  assert.match(html, /voice-stream\.js\?v=41/);
  assert.match(worker, /alfred-shell-v41/);\n  assert.match(worker, /voice-stream\\.js\\?v=41/);
});
