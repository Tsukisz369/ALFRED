import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
const voice = html.slice(html.indexOf("async function reproduzirRespostaChamada"), html.indexOf("function retomarEscutaChamada"));

test("chamada de voz tem watchdog quando Safari aceita speak sem iniciar áudio", () => {
  assert.match(voice, /utterance\.onstart=\(\)=>limparWatchdog\(\)/);
  assert.match(voice, /watchdog=setTimeout\(\(\)=>usarVozServidor/);
  assert.match(voice, /4500\)/);
});

test("fallback de voz do servidor é executado uma única vez e cancela a síntese nativa", () => {
  assert.match(voice, /fallbackIniciado=false/);
  assert.match(voice, /fallbackIniciado\)return/);
  assert.match(voice, /window\.speechSynthesis\.cancel\(\)/);
  assert.match(voice, /await reproduzirAudioServidor\(textoFalado\)/);
});

test("fim e erro da síntese nativa limpam o watchdog", () => {
  assert.match(voice, /utterance\.onend=\(\)=>\{[\s\S]*?limparWatchdog\(\)/);
  assert.match(voice, /utterance\.onerror=evento=>usarVozServidor/);
});
