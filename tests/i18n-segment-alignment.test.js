import test from "node:test";
import assert from "node:assert/strict";
import { traduzirLoteGoogle } from "../functions/api/translate.js";

function mockGoogle(text, delay=0) {
  return async input => {
    const url = new URL(String(input));
    const source = url.searchParams.get("q");
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    if (source === "falha") throw new Error("simulated upstream failure");
    return new Response(JSON.stringify([[[ "EN:" + source, source, null ]]]), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  };
}

test("tradução preserva a ordem original mesmo com respostas em tempos diferentes", async () => {
  const inputs = ["primeiro", "segundo", "terceiro"];
  const result = await traduzirLoteGoogle(inputs, "en", async input => {
    const url = new URL(String(input));
    const source = url.searchParams.get("q");
    if (source === "primeiro") await new Promise(resolve => setTimeout(resolve, 18));
    if (source === "segundo") await new Promise(resolve => setTimeout(resolve, 2));
    return new Response(JSON.stringify([[[ "EN:" + source, source, null ]]]), { status: 200 });
  });
  assert.deepEqual(result.translations, ["EN:primeiro", "EN:segundo", "EN:terceiro"]);
  assert.equal(result.failed, 0);
});

test("falha de um segmento não descarta traduções dos demais", async () => {
  const inputs = ["um", "falha", "três"];
  const result = await traduzirLoteGoogle(inputs, "en", mockGoogle("", 1));
  assert.deepEqual(result.translations, ["EN:um", "falha", "EN:três"]);
  assert.equal(result.failed, 1);
});

test("números e códigos sem letras não geram chamadas externas", async () => {
  let calls = 0;
  const result = await traduzirLoteGoogle(["2026", "01/02/2026", "GPT-5"], "en", async () => {
    calls++;
    return new Response(JSON.stringify([[[ "translated" ]]]), { status: 200 });
  });
  assert.deepEqual(result.translations, ["2026", "01/02/2026", "GPT-5"]);
  assert.equal(result.failed, 0);
  assert.equal(calls, 0);
});
