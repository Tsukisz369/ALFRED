import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

function colorChannels(value) {
  const hex = value.trim().replace(/^#/, "");
  const full = hex.length === 3 ? [...hex].map(part => part + part).join("") : hex;
  assert.match(full, /^[0-9a-f]{6}$/i, "expected a six digit hex color: " + value);
  return [0, 2, 4].map(index => parseInt(full.slice(index, index + 2), 16) / 255);
}

function luminance(value) {
  const channels = colorChannels(value).map(channel =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  );
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrast(a, b) {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

function token(block, name) {
  const match = block.match(new RegExp(name + ":([^;]+)"));
  assert.ok(match, "missing theme token " + name);
  return match[1].trim();
}

test("a home page leaves both themes to the shared token system", async () => {
  const home = await read("../public/index.html");
  const theme = await read("../public/theme.css");
  assert.doesNotMatch(home, /--(?:bg|fg)-[0-4]:[^;]+!important/);
  assert.doesNotMatch(home, /color-scheme\s*:\s*dark\s*!important/i);
  assert.match(home, /background-color:var\(--alfred-bg\)/);
  assert.match(home, /color:var\(--alfred-muted\)!important/);
  assert.match(theme, /html\[data-tema="claro"\][\s\S]*boas-vindas/);
});

test("all four text levels pass WCAG AA on both theme backgrounds", async () => {
  const theme = await read("../public/theme.css");
  const dark = theme.match(/:root,html\[data-tema="escuro"\]\{([^}]+)\}/)?.[1];
  const light = theme.match(/html\[data-tema="claro"\]\{([^}]+)\}/)?.[1];
  assert.ok(dark && light, "both theme token blocks must exist");
  for (const [name, block] of [["dark", dark], ["light", light]]) {
    const background = token(block, "--bg-0");
    for (const level of ["--fg-0", "--fg-1", "--fg-2", "--fg-3"]) {
      const ratio = contrast(token(block, level), background);
      assert.ok(ratio >= 4.5, name + " " + level + " contrast is " + ratio.toFixed(2) + ":1");
    }
  }
});

test("the interface selector, settings page, and translation API share supported languages", async () => {
  const i18n = await read("../public/i18n.js");
  const api = await read("../functions/api/translate.js");
  const settings = await read("../public/configuracoes/geral.html");
  const frontend = JSON.parse(i18n.match(/const languages=(\[[^\]]+\])/)[1]);
  const backend = JSON.parse(api.match(/const LANGUAGES = new Set\((\[[^\]]+\])\)/)[1]);
  assert.deepEqual(frontend.filter(value => value !== "pt-BR"), backend);
  const selected = [...settings.matchAll(/<option value="([^"]+)"/g)]
    .map(match => match[1])
    .filter(value => frontend.includes(value));
  assert.deepEqual(selected, frontend);
});

test("translation covers action prompts and retries transient failures without retranslating cached text", async () => {
  const i18n = await read("../public/i18n.js");
  const home = await read("../public/index.html");
  assert.match(i18n, /\.chip-sugestao\[data-msg\]/);
  assert.match(i18n, /applicableAttrs[^\n]*data-msg/);
  assert.match(i18n, /attempt<2/);
  assert.match(i18n, /inFlight/);
  assert.match(i18n, /cache\[item\.key\]=value/);
  assert.match(i18n, /attributeFilter:\[[^\]]*data-msg/);
  assert.match(home, /class="item-historico[\s\S]{0,120}data-no-translate/);
});
