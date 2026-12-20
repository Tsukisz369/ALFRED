import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("frontend and backend use bounded upstream timeouts", () => {
  const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(html, /provider === "antigravity" \? 15000 : provider === "openrouter" && model === "amazon\/ergo-1\.0" \? 65000 : 18000/);
  const backend = readFileSync(new URL("../functions/api/chat.js", import.meta.url), "utf8");
  assert.match(backend, /provider === "OpenRouter" && model === "amazon\\/ergo-1\\.0" \\? 65000 : 20000/);
  assert.match(backend, /provider === "OpenRouter" && model === "amazon\\/ergo-1\\.0" \? 65000 : 20000/);
});
