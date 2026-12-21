import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { classifyCognitiveProfile } from "../functions/_cognitive-engine.js";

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

test("auto e contextual/generativo nunca caem no perfil restrito por mensagem curta", () => {
  for (const requested of ["auto", "contextual", "generative", "contextual/generative"]) {
    assert.equal(classifyCognitiveProfile("Olá alfred, como se sente?", requested).profile, "contextual");
  }
});

test("perfil restrito só é ativado quando explicitamente selecionado", () => {
  assert.equal(classifyCognitiveProfile("Olá alfred, como se sente?", "restricted").profile, "restricted");
  assert.equal(classifyCognitiveProfile("Olá alfred, como se sente?", "domain_restricted").profile, "restricted");
});

test("roteador rejeita fallback NLU fraco no perfil generativo e usa identidade efetiva", () => {
  assert.match(html, /const regraLocalDeBaixaConfianca[\s\S]*?if \(!perfilRestritoSolicitado && regraLocalDeBaixaConfianca\)/);
  assert.match(html, /const provedorEfetivo = String\(dados\.execution\?\.provider \|\| dados\.provider \|\| provider\)/);
  assert.match(html, /const MAX_PROVIDER_ATTEMPTS = 8/);
});
