import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import "../public/alfred-core.js";

const core = globalThis.ALFRED_CORE;

test("Alfred Core indexed search remains deterministic for deep article terms", () => {
  const a = core.search("licenciamento proveniência checksum redistribuição", 4);
  const b = core.search("licenciamento proveniência checksum redistribuição", 4);
  assert.deepEqual(a.map(x => x.id), b.map(x => x.id));
  assert.ok(a.length > 0);
});

test("Alfred Core index is inverted and candidate-bounded rather than scanning the full corpus", async () => {
  const source = await readFile(new URL("../public/alfred-core.js", import.meta.url), "utf8");
  assert.match(source, /const INDEX=\(\(\)=>/);
  assert.match(source, /for\(const i of INDEX\.get\(term\)\|\|\[\]\)/);
  assert.match(source, /candidates\.size>=240/);
});

test("Alfred Core UI is explicitly selectable and reports automatic offline fallback", async () => {
  const [ui, css] = await Promise.all([
    readFile(new URL("../public/alfred-evolution.js", import.meta.url), "utf8"),
    readFile(new URL("../public/alfred-evolution.css", import.meta.url), "utf8")
  ]);
  assert.match(ui, /alfred-core/);
  assert.match(ui, /Alfred Core · Offline/);
  assert.match(css, /#learning-recommendation\[hidden\]\{display:none!important\}/);
  assert.match(css, /backdrop-filter:blur\(24px\) saturate\(140%\)/);
});
