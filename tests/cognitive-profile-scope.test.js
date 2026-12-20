import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");

test("perfil cognitivo é passado explicitamente do envio para o backend", () => {
  assert.match(html, /const perfilCognitivo = document\.getElementById\("alfred-cognitive-profile"\)/);
  assert.match(html, /fallbackOrder: infoModelo\.fallbackOrder,\s*cognitiveProfile: perfilCognitivo,/);
  assert.match(html, /cognitiveProfile: opcoes\.cognitiveProfile \|\| "auto"/);
  assert.doesNotMatch(html, /cognitiveProfile: perfilCognitivo,\s*\}\),/);
});

test("perfil cognitivo é preservado em todas as tentativas de fallback", () => {
  const calls = html.match(/return chamarBackend\(mensagens, (?:proximoModelo|modeloAlternativo), contextoBusca, \{[^}]*cognitiveProfile: opcoes\.cognitiveProfile[^}]*\}\);/g) || [];
  assert.equal(calls.length, 3, "as três rotas de fallback devem propagar o perfil cognitivo");
});
