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


test("github_review_pr lê metadados e diffs apenas do repositório autenticado", async () => {
  const sessionToken = "a".repeat(64);
  const token = "ghp_" + "b".repeat(36);
  const keyBytes = Uint8Array.from({ length: 32 }, (_, index) => index + 1);
  const keyHex = [...keyBytes].map(byte => byte.toString(16).padStart(2, "0")).join("");
  const iv = Uint8Array.from({ length: 12 }, (_, index) => index + 10);
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "AES-GCM" }, false, ["encrypt"]);
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(token));
  const toBase64 = bytes => Buffer.from(bytes).toString("base64");
  const connection = {
    user_id: "user-1", repo_owner: "owner", repo_name: "repo", default_branch: "main",
    encrypted_token: toBase64(encrypted), iv: toBase64(iv),
  };
  const db = {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            first: async () => {
              if (sql.includes("SELECT users.id")) return { id: "user-1", email: "kim@example.test", name: "Kim" };
              if (sql.includes("INSERT INTO rate_limits")) return { hits: 1 };
              if (sql.includes("SELECT * FROM github_connections")) return connection;
              return null;
            },
            run: async () => ({ success: true }),
          };
        },
        run: async () => ({ success: true }),
      };
    },
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async url => {
    const target = String(url);
    if (target.endsWith("/pulls/7")) return new Response(JSON.stringify({
      number: 7, title: "Corrigir autenticação", state: "open", draft: false, merged: false,
      body: "Revisar o fluxo de login.", user: { login: "author" },
      base: { ref: "main", sha: "a".repeat(40) }, head: { ref: "fix/login", sha: "b".repeat(40) },
      additions: 8, deletions: 2, changed_files: 1,
    }), { status: 200, headers: { "Content-Type": "application/json" } });
    if (target.endsWith("/pulls/7/files?per_page=100")) return new Response(JSON.stringify([{
      filename: "functions/api/login.js", status: "modified", additions: 8, deletions: 2, changes: 10,
      patch: "@@ -1,2 +1,8 @@\n+const authenticated = true;",
    }]), { status: 200, headers: { "Content-Type": "application/json" } });
    return new Response(JSON.stringify({ message: "Not found" }), { status: 404, headers: { "Content-Type": "application/json" } });
  };
  try {
    const result = await executarFerramentaAlfred("github_review_pr", { number: 7 }, {
      request: new Request("https://alfred.kimpierre.com.br/api/chat", {
        headers: { Cookie: "alfred_session=" + sessionToken, "CF-Connecting-IP": "127.0.0.1" },
      }),
      env: { DB: db, GITHUB_TOKEN_ENCRYPTION_KEY: keyHex },
    });
    assert.equal(result.repository, "owner/repo");
    assert.equal(result.pullRequest.title, "Corrigir autenticação");
    assert.equal(result.pullRequest.headRef, "fix/login");
    assert.equal(result.totalChangedFiles, 1);
    assert.equal(result.diffExcerpts[0].path, "functions/api/login.js");
    assert.match(result.diffExcerpts[0].patch, /authenticated/);
  } finally {
    globalThis.fetch = originalFetch;
  }
});


test("pedidos explícitos de Context7 ignoram cache e exigem execução de ferramenta", async () => {
  const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(html, /exigeExecucaoFerramenta/);
  assert.match(html, /!exigeFerramenta && !modosSemCache/);
  assert.ok(html.includes("exigeFerramenta ? Promise.resolve(null) : buscarRespostaMemoriaLocal(texto)"));
  assert.ok(html.includes("if (!exigeFerramenta && !respostaMemoria) respostaMemoria = memoriaLocal"));
});


test("fallback automático não fica preso à Cloudflare e percorre outros provedores", async () => {
  const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(html, /fallbackOrder:\[\.\.\.new Set\(\[escolhido\.provider, \.\.\.ordemFallback\]\)\]/);
  assert.match(html, /const prioridade = \[\.\.\.new Set\(\[\.\.\.fallbackOrder, "gemini", "groq", "cohere", "cloudflare", "openrouter", "antigravity", "omniroute"\]\)\]/);
  assert.match(html, /async function proximoProviderFallback\(tentados, fallbackOrder = \[\], onStage = \(\) => \{\}, deadlineAt = Date\.now\(\) \+ PROVIDER_CHAIN_BUDGET_MS\)/);
  assert.match(html, /const MAX_PROVIDER_ATTEMPTS = 7/);
  assert.match(html, /title: "Auditoria de roteamento concluída"/);
  assert.match(html, /credenciais\/configuração ausentes/);
  assert.match(html, /OmniRoute não configurado\/indisponível/);
  assert.match(html, /title:"Tentativa malsucedida"/);
  assert.match(html, /title:"Tentativa bem-sucedida"/);
  assert.match(html, /title:"Tentativa não enviada"/);
  assert.match(html, /else if \(nome === "omniroute" && !omnirouteDisponivel\) motivo = "OmniRoute não configurado\/indisponível";/);
  assert.doesNotMatch(html, /const somenteCloudflare =/);
  assert.match(html, /fallbackOrder:\[\.\.\.new Set\(\[escolhido\.provider, \.\.\.ordemFallback\]\)\]/);
});


test("pedidos explícitos Context7 exigem resolver e consultar a documentação antes de responder", async () => {
  const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  const chat = await readFile(new URL("../functions/api/chat.js", import.meta.url), "utf8");
  const cloudflare = await readFile(new URL("../functions/_cloudflare-ai.js", import.meta.url), "utf8");
  assert.match(html, /forceContext7: \/\\bcontext7\\b\/i\.test/);
  assert.match(chat, /\{ request, env, forceContext7, disableWebSearch: pesquisaJaTemResultados \}/);
  assert.match(chat, /round === 0 \? \{ allowedFunctionNames: \["context7_resolve_library"\] \}/);
  assert.match(chat, /round === 1 \? \{ allowedFunctionNames: \["context7_query_docs"\] \}/);
  assert.match(chat, /tool_choice:\s*toolContext\?\.forceContext7 && round === 0/);
  assert.match(chat, /round === 0[\s\S]*context7_resolve_library[\s\S]*round === 1[\s\S]*context7_query_docs[\s\S]*: "auto"/);
  assert.match(chat, /const resolved = calls\.some\(call => call\.name === "context7_resolve_library" && call\.ok\)/);
  assert.match(chat, /const queried = calls\.some\(call => call\.name === "context7_query_docs" && call\.ok\)/);
  assert.ok(cloudflare.includes('toolContext?.forceContext7 && round === 0'));
  assert.ok(cloudflare.includes('toolContext?.forceContext7 && round === 1'));
  assert.ok(cloudflare.includes('name: "context7_resolve_library"'));
  assert.ok(cloudflare.includes('name: "context7_query_docs"'));
});

test("erros dos provedores são exibidos com diagnóstico técnico no histórico", async () => {
  const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(html, /const detalheTecnico = String\(diagnostico \|\| err\?\.message/);
  assert.match(html, /falhou \(" \+ codigoTecnico \+ "\): " \+ detalheTecnico/);
});


test("GitHub integration surfaces rate-limit metadata without exposing authorization credentials", async () => {
  const source = await readFile(new URL("../functions/api/github.js", import.meta.url), "utf8");
  assert.match(source, /X-RateLimit-Remaining/);
  assert.match(source, /X-RateLimit-Reset/);
  assert.match(source, /error\.retryAfter/);
  assert.match(source, /response\.status===429/);
  assert.doesNotMatch(source, /console\.(?:log|info|warn|error)\([^\n]*token/i);
});
