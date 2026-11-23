import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
const voice = html.slice(html.indexOf("async function reproduzirRespostaChamada"), html.indexOf("function retomarEscutaChamada"));

test("chamada de voz usa watchdog para detectar Safari sem início de áudio", () => {
  assert.ok(voice.includes("utterance.onstart="));
  assert.ok(voice.includes('watchdog=setTimeout(()=>fallback("o Safari não iniciou a reprodução"),7000)'));
  assert.ok(voice.includes("Math.min(240000"));
  assert.ok(voice.includes("Math.max(12000"));
});

test("fallback de voz do servidor é único e cancela a síntese nativa", () => {
  assert.ok(voice.includes("fallbackIniciado=false"));
  assert.ok(voice.includes("concluido||fallbackIniciado"));
  assert.ok(voice.includes("sintese.cancel()"));
  assert.ok(voice.includes("await reproduzirAudioServidor(textoFalado)"));
});

test("fim e erro da síntese nativa limpam o watchdog", () => {
  assert.ok(/utterance\.onend=[\s\S]*?limparWatchdog\(\)/.test(voice));
  assert.ok(voice.includes("utterance.onerror=evento=>fallback"));
});
