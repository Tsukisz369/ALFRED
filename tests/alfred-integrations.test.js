import test from "node:test";
import assert from "node:assert/strict";
import { normalizarBaseOmniRoute } from "../functions/api/chat-omniroute.js";
import { analisarRiscosCodigo } from "../functions/api/assistant-tools.js";

test("OmniRoute normaliza domínio HTTPS para /v1", () => {
  assert.equal(normalizarBaseOmniRoute("https://gateway.example.com"), "https://gateway.example.com/v1");
  assert.equal(normalizarBaseOmniRoute("https://gateway.example.com/v1/"), "https://gateway.example.com/v1");
  assert.equal(normalizarBaseOmniRoute("https://gateway.example.com/api"), "https://gateway.example.com/api/v1");
});

test("OmniRoute rejeita HTTP, loopback e hosts internos", () => {
  assert.throws(() => normalizarBaseOmniRoute("http://gateway.example.com"), /HTTPS/);
  assert.throws(() => normalizarBaseOmniRoute("https://localhost:20128"), /domínio público/);
  assert.throws(() => normalizarBaseOmniRoute("https://127.0.0.1:20128"), /domínio público/);
  assert.throws(() => normalizarBaseOmniRoute("https://service.internal"), /domínio público/);
});

test("OmniRoute rejeita credenciais e parâmetros embutidos na URL", () => {
  assert.throws(() => normalizarBaseOmniRoute("https://user:pass@gateway.example.com/v1"), /credenciais/);
  assert.throws(() => normalizarBaseOmniRoute("https://gateway.example.com/v1?token=x"), /credenciais/);
});

test("scanner encontra credenciais sem expor o valor", () => {
  const findings = analisarRiscosCodigo('const API_KEY = "super-secret-value-12345";', "src/config.js");
  assert.equal(findings.length, 1);
  assert.equal(findings[0].rule, "hardcoded-secret");
  assert.match(findings[0].snippet, /REDACTED/);
  assert.doesNotMatch(findings[0].snippet, /super-secret-value/);
});

test("scanner detecta sinks e execução dinâmica", () => {
  const findings = analisarRiscosCodigo([
    "target.innerHTML = userInput;",
    "const answer = eval(payload);",
    "const fn = new Function(source);",
  ].join("\n"), "src/app.js");
  assert.deepEqual(new Set(findings.map(x => x.rule)), new Set(["html-injection-sink","dynamic-eval","dynamic-function"]));
});

test("scanner não sinaliza arquivo vazio", () => {
  assert.deepEqual(analisarRiscosCodigo("", "empty.js"), []);
});
