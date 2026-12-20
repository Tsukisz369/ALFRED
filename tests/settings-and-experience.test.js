import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("configurações oferecem navegação direta sem perfil redundante", async () => {
  const home = await read("../public/configuracoes.html");
  for (const href of [
    "/configuracoes/geral.html",
    "/configuracoes/fontes.html",
    "/configuracoes/verificacao.html",
    "/configuracoes/desenvolvedor.html",
    "/configuracoes/diagnostico.html",
    "/plugins.html",
    "/termos",
  ]) assert.ok(home.includes(href), "link ausente: " + href);
  assert.ok(!home.includes('href="/configuracoes/perfil.html"'));
  assert.match(home, /Aparência e idioma/);
});

test("modo desenvolvedor usa controle compacto e persiste a preferência", async () => {
  const page = await read("../public/configuracoes/desenvolvedor.html");
  assert.match(page, /width:44px!important;height:25px!important/);
  assert.match(page, /localStorage\.setItem\("alfred-developer-mode"/);
  assert.match(page, /role="switch"/);
});

test("página de plugins consulta estado real de GitHub e Google Drive por usuário", async () => {
  const page = await read("../public/plugins.html");
  assert.match(page, /Integrações da sua conta/);
  assert.match(page, /fetch\("\/api\/github"/);
  assert.match(page, /fetch\("\/api\/drive\?action=status"/);
  assert.match(page, /Conectado/);
  assert.match(page, /Não conectado/);
  assert.match(page, /loadConnections\(\)/);
  assert.match(page, /github-tool-load/);
  assert.match(page, /fetch\("\/api\/github\?tree=1"/);
  assert.match(page, /fetch\("\/api\/github\?path="/);
  assert.match(page, /drive-tool-load/);
  assert.match(page, /fetch\("\/api\/drive\?action=list"/);
  assert.match(page, /action=download&id=/);
});

test("catálogo de plugins identifica referências reais sem fingir instalação", async () => {
  const page = await read("../public/plugins.html");
  assert.match(page, /MCP Registry oficial/);
  assert.match(page, /googleworkspace-mcp/);
  assert.match(page, /github\/github-mcp-server/);
  assert.match(page, /plugin-search/);
  const api = await read("../functions/api/plugins.js");
  assert.match(api, /registry\.modelcontextprotocol\.io/);
  assert.match(api, /version/);
  assert.match(api, /3 caracteres/);
  assert.match(api, /searchParams\.set\("cursor"/);
  assert.match(page, /plugin-load-more/);
  assert.match(page, /search\(activeSearch,true\)/);
  assert.match(page, /nextCursor=data\.nextCursor/);
});

test("Codex diferencia editor GitHub de terminal Linux real", async () => {
  const page = await read("../public/configuracoes/desenvolvedor.html");
  assert.match(page, /ainda não é um terminal Linux interativo/);
  assert.match(page, /Cloudflare Sandbox/);
  assert.match(page, /exige o plano Workers Paid/);
  assert.match(page, /dash\.cloudflare\.com\/\?to=\/\:account\/workers\/plans/);
  const codex = await read("../public/codex.html");
  assert.match(codex, /Workspace GitHub/);
  assert.match(codex, /Aprovar|criar branch|pull request/i);
});

test("chamada usa cérebro e tenta síntese do servidor quando a voz nativa falha", async () => {
  const page = await read("../public/index.html");
  assert.match(page, /id="voice-orb"><i data-lucide="brain"/);
  assert.match(page, /Ativa a permissão de áudio ainda dentro do gesto do usuário/);
  assert.match(page, /A voz nativa não concluiu; tentando voz do servidor/);
  assert.match(page, /o Safari não iniciou a reprodução/);
  assert.ok(page.includes("Math.min(240000"));
  assert.match(page, /reproduzirAudioServidor\(textoFalado\)/);
});

test("perfil impede rolagem da página de fundo e mantém rolagem interna", async () => {
  const page = await read("../public/index.html");
  assert.match(page, /body\.profile-modal-open\{overflow:hidden!important/);
  assert.match(page, /overscroll-behavior:contain/);
  assert.match(page, /classList\.add\("profile-modal-open"\)/);
  assert.match(page, /classList\.remove\("profile-modal-open"\)/);
});

test("seletor de modelos mantém separação visual entre opções", async () => {
  const page = await read("../public/index.html");
  assert.match(page, /gap:7px!important/);
  assert.match(page, /min-height:44px;padding:10px 12px/);
  assert.match(page, /border:1px solid rgba\(167,139,250,.34\)/);
});

test("ícones das configurações usam símbolos Lucide sem glifos improvisados", async () => {
  const page = await read("../public/configuracoes.html");
  for (const icon of ["palette","brain","shield-check","puzzle","terminal","folder","database","bug","file-text"]) {
    assert.ok(page.includes('data-lucide="' + icon + '"'), "ícone ausente: " + icon);
  }
  assert.match(page, /lucide@1\.77\.0/);
  assert.doesNotMatch(page, /<i>[◉◎✧✓⊞⌘◇▤⇩⚑]<\/i>/);
});

test("chat Gemini executa ferramentas nativas apenas em contexto autenticado", async () => {
  const chat = await read("../functions/api/chat.js");
  const tools = await read("../functions/api/assistant-tools.js");
  const drive = await read("../functions/api/drive.js");
  assert.match(chat, /GEMINI_ACCOUNT_TOOLS/);
  assert.match(chat, /functionCallingConfig: \{[\s\S]*mode: toolContext\?\.forceContext7 && round < 2 \? "ANY" : "AUTO"/);
  assert.match(chat, /executarFerramentaAlfred\(call\.name/);
  assert.match(chat, /toolCalls: result\.toolCalls/);
  assert.match(tools, /github_list_files/);
  assert.match(tools, /github_read_file/);
  assert.match(tools, /drive_list_files/);
  assert.match(tools, /drive_read_file/);
  assert.match(tools, /onRequestGet/);
  assert.match(drive, /action==="read"/);
  assert.match(drive, /Arquivo não pertence à biblioteca Alfred desta conta/);
  assert.match(drive, /100000/);
});

test("ferramentas de conta permanecem somente de leitura e incluem Context7 e scanner", async () => {
  const chat = await read("../functions/api/chat.js");
  const toolsModule = await import("../functions/api/assistant-tools.js");
  const { GEMINI_ACCOUNT_TOOLS } = await import("../functions/api/chat.js");
  assert.match(chat, /MAX_TOOL_CALLS_PER_TURN = 12/);
  assert.match(chat, /FLUXO DE DESENVOLVIMENTO ALFRED \(TDD\)/);
  assert.deepEqual(GEMINI_ACCOUNT_TOOLS.map(tool => tool.name), [
    "github_list_files", "github_read_file", "github_review_pr", "drive_list_files", "drive_read_file",
    "context7_resolve_library", "context7_query_docs", "github_security_scan",
    "agent_task_create", "agent_task_status", "agent_task_run",
    "web_search", "qa_dataset_search", "library_catalog_search", "gmail_search", "gmail_create_draft", "youtube_search", "youtube_get_transcript", "home_list_devices", "home_control_device"
  ]);
  assert.match(GEMINI_ACCOUNT_TOOLS.find(tool => tool.name === "github_security_scan").description, /Somente leitura/);
  assert.match(GEMINI_ACCOUNT_TOOLS.find(tool => tool.name === "context7_query_docs").description, /documentação/);
  await assert.rejects(
    () => toolsModule.executarFerramentaAlfred("github_delete_repository", {}, { request: new Request("https://alfred.kimpierre.com.br"), env: {} }),
    /não reconhecida ou não permitida/
  );
  await assert.rejects(
    () => toolsModule.executarFerramentaAlfred("github_read_file", { path: "../secrets" }, { request: new Request("https://alfred.kimpierre.com.br"), env: {} }),
    /não foi possível|caminho|não conectado|não autenticado/i
  );
});


test("chat exibe e persiste o uso real das ferramentas do Gemini no resumo operacional", async () => {
  const page = await read("../public/index.html");
  assert.match(page, /const chamadasFerramentas = Array\.isArray\(dados\.toolCalls\)/);
  assert.match(page, /toolCalls: chamadasFerramentas/);
  assert.match(page, /github_read_file: "Ler arquivo do GitHub"/);
  assert.match(page, /github_review_pr: "Revisar pull request do GitHub"/);
  assert.match(page, /drive_read_file: "Ler arquivo do Google Drive"/);
  assert.match(page, /context7_query_docs: "Consultar documentação no Context7"/);
  assert.match(page, /github_security_scan: "Auditar código do GitHub"/);
  assert.match(page, /title: ferramenta\.ok \? "Ferramenta consultada" : "Falha na ferramenta"/);
  assert.match(page, /toolCalls:dadosMsg\.toolCalls/);
  assert.match(page, /provider === "antigravity" \? 15000 : provider === "openrouter" && model === "amazon\/ergo-1\.0" \? 65000 : 18000/);
});


test("plugins distingue falha de rede de sessão não autenticada", async () => {
  const page = await read("../public/plugins.html");
  assert.match(page, /status:r\.status,data:await r\.json\(\)/);
  assert.match(page, /Falha na consulta/);
  assert.match(page, /gh\.value\.status===401/);
  assert.match(page, /drive\.value\.status===401/);
});
