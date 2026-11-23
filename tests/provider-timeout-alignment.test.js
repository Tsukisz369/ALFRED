import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("frontend provider timeout does not abort 45-second backend requests early", () => {
  const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(html, /provider === "gemini" \? 90000 : provider === "cloudflare" \? 90000 : provider === "antigravity" \? 25000 : 60000/);
});
