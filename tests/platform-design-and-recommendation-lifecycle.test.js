import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("recomendação é descartada ao enviar mensagem e ao abrir nova conversa", async () => {
  const [page, recommendation] = await Promise.all([
    read("../public/index.html"),
    read("../public/learning-recommendation.js"),
  ]);
  assert.match(page, /alfred:message-sent/);
  assert.match(page, /alfred:new-conversation/);
  assert.match(recommendation, /function resetRecommendation\(\)/);
  assert.match(recommendation, /window\.addEventListener\("alfred:new-conversation", resetRecommendation\)/);
  assert.match(recommendation, /window\.addEventListener\("alfred:message-sent", resetRecommendation\)/);
  assert.match(recommendation, /controller\?\.abort\(\)/);
  assert.match(recommendation, /ui\.hidden = true/);
});

test("design adaptativo usa tipografia nativa Apple e Roboto no Android", async () => {
  const [page, css, js] = await Promise.all([
    read("../public/index.html"),
    read("../public/platform-design.css"),
    read("../public/platform-design.js"),
  ]);
  assert.match(page, /platform-design\.css\?v=1/);
  assert.match(page, /platform-design\.js\?v=1/);
  assert.match(page, /fonts\.googleapis\.com\/css2\?family=Roboto/);
  assert.match(js, /root\.dataset\.platform = isIOS \? "ios" : isAndroid \? "android" : "desktop"/);
  assert.match(css, /data-platform="android"/);
  assert.match(css, /font-family:-apple-system,BlinkMacSystemFont,"SF Pro Text"/);
});

test("superfície de recomendação só aparece quando existe uma sugestão de rascunho", async () => {
  const [js, css] = await Promise.all([
    read("../public/learning-recommendation.js"),
    read("../public/platform-design.css"),
  ]);
  assert.match(js, /if \(query\.length < 8\) \{\s*ui\.hidden = true/);
  assert.match(js, /input\.addEventListener\("blur", \(\) => \{\s*if \(!String\(input\.value \|\| ""\)\.trim\(\)\) ui\.hidden = true/);
  assert.match(css, /#learning-rec-apply:disabled\{display:none!important\}/);
});
