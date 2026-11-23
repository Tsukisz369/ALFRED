import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { normalizarBaseOmniRoute, normalizarChaveOmniRoute } from "../functions/_chat-omniroute.js";
import { analisarRiscosCodigo, executarFerramentaAlfred } from "../functions/api/assistant-tools.js";
import { normalizarModelosOmniRoute } from "../functions/api/models/omniroute.js";
import { ferramentasDisponiveis } from "../functions/api/chat.js";

test("OmniRoute normaliza domínio HTTPS para /v1", () => {
  assert.equal(normalizarBaseOmniRoute("https://gateway.example.com"), "https://gateway.example.com/v1");
  assert.equal(normalizarBaseOmniRoute("https://gateway.example.com/v1/"), "https://gateway.example.com/v1");
  assert.equal(normalizarBaseOmniRoute("https://gateway.example.com/api"), "https://gateway.example.com/api/v1");
});

test("catálogo OmniRoute inclui variantes automáticas e combos personalizados, excluindo modelos não conversacionais", () => {
  const models = normalizarModelosOmniRoute({ data: [
    { id: "auto" },
    { id: "meu-combo-livre" },
    { id: "combo/coding-pro" },
    { id: "anthropic/claude-sonnet" },
    { id: "openai/text-embedding-3-small" },
    { id: "provider/image-gen" },
    { id: "bad\\nmodel" },
  ] });
  const ids = models.map(model => model.id);
  assert.ok(ids.includes("auto"));
  assert.ok(ids.includes("auto/coding"));
  assert.ok(ids.includes("meu-combo-livre"));
  assert.ok(ids.includes("combo/coding-pro"));
  assert.ok(ids.includes("anthropic/claude-sonnet"));
  assert.ok(!ids.includes("openai/text-embedding-3-small"));
  assert.ok(!ids.includes("provider/image-gen"));
  assert.ok(!ids.includes("bad\\nmodel"));
  assert.equal(models.find(model => model.id === "combo/coding-pro").kind, "combo");
});

test("OmniRoute normaliza o prefixo Bearer sem alterar a chave", () => {
  assert.equal(normalizarChaveOmniRoute("Bearer abc123"), "abc123");
  assert.equal(normalizarChaveOmniRoute("  abc123  "), "abc123");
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


test("Context7 exige chave de API antes de tentar acesso externo", async () => {
  await assert.rejects(
    () => executarFerramentaAlfred("context7_resolve_library", {
      libraryName: "React", query: "Como usar hooks"
    }, {
      request: new Request("https://alfred.kimpierre.com.br"),
      env: {},
    }),
    /CONTEXT7_API_KEY/
  );
});


test("Context7 não é anunciado aos modelos quando a chave está ausente", () => {
  const names = ferramentasDisponiveis({}).map(tool => tool.name);
  assert.ok(!names.includes("context7_resolve_library"));
  assert.ok(!names.includes("context7_query_docs"));
  assert.ok(names.includes("github_security_scan"));
});

test("Context7 é anunciado aos modelos quando a chave está configurada", () => {
  const names = ferramentasDisponiveis({ CONTEXT7_API_KEY: "configured-test-key" }).map(tool => tool.name);
  assert.ok(names.includes("context7_resolve_library"));
  assert.ok(names.includes("context7_query_docs"));
});


test("seletor oculta OmniRoute enquanto o gateway não estiver configurado", async () => {
  const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(html, /let omnirouteDisponivel = false;/);
  assert.match(html, /if \(provider === "omniroute" && !omnirouteDisponivel\) continue;/);
  assert.match(html, /omnirouteDisponivel = Boolean\(cfg\.configuredProviders\?\.omniroute\)/);
});
