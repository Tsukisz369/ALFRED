import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("trace de processamento mede intervalos entre marcos reais sem inventar duração para eventos sintéticos", async () => {
  const page = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(page, /const traceFinishedAt = Date\.now\(\)/);
  assert.match(page, /eventosCronometrados[\s\S]*filter\(item => Number\.isFinite\(item\.timestamp\)\)/);
  assert.match(page, /atual\.etapa\.durationMs = Math\.max\(0, Math\.min\(600000/);
  assert.match(page, /timestamp: traceFinishedAt/);
  assert.match(page, /const duracaoMs = Number\(etapa\.durationMs\)/);
  assert.match(page, /duracaoMs \/ 1000/);
});
