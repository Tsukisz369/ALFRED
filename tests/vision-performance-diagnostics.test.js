import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("visual analysis uses the low-latency Gemini vision configuration", async () => {
  const source = await readFile(new URL("../functions/api/vision.js", import.meta.url), "utf8");
  assert.match(source, /gemini-3\.5-flash-lite/);
  assert.match(source, /thinkingConfig:\s*\{\s*thinkingLevel:\s*"MINIMAL"/);
  assert.match(source, /maxOutputTokens:\s*\/.*\?\s*1400\s*:\s*1000/s);
  assert.match(source, /AbortSignal\.timeout\(45000\)/);
});

test("screen-analysis prompts prioritize actionable observations and uncertainty", async () => {
  const source = await readFile(new URL("../functions/api/vision.js", import.meta.url), "utf8");
  assert.match(source, /function buildVisionInstructions\(prompt\)/);
  assert.match(source, /problemas, alertas ou estados claramente visíveis/);
  assert.match(source, /declare incertezas/);
  assert.match(source, /Não identifique pessoas reais/);
  assert.match(source, /Nunca invente contagens, tamanhos de memória, estatísticas/);
  assert.match(source, /Não deduza conteúdo de conversas, histórico ou arquivos/);
});

test("vision API returns sanitized timing, image size, finish reason and provider usage", async () => {
  const source = await readFile(new URL("../functions/api/vision.js", import.meta.url), "utf8");
  assert.match(source, /providerMs/);
  assert.match(source, /parseMs/);
  assert.match(source, /totalMs/);
  assert.match(source, /imageBytes/);
  assert.match(source, /serverTiming/);
  assert.match(source, /upstreamStatus/);
  assert.match(source, /responseId: result\.responseId/);
  assert.match(source, /usage:\s*result\.usageMetadata\s*\|\|\s*null/);
  assert.match(source, /finishReason:\s*result\.candidates\?\.\[0\]\?\.finishReason/);
  assert.match(source, /image_stored:\s*false/);
});

test("chat processing trace displays visual latency and only provider-reported token fields", async () => {
  const source = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(source, /Diagnóstico da análise visual/);
  assert.match(source, /Tempo até os headers do Gemini/);
  assert.match(source, /usage\.promptTokenCount/);
  assert.match(source, /usage\.candidatesTokenCount/);
  assert.match(source, /O provedor não informou a divisão de tokens/);
  assert.match(source, /gemini-3\.5-flash-lite/);
});
