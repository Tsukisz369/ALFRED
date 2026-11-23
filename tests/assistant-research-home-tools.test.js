import test from "node:test";
import assert from "node:assert/strict";
import { searchCorpusCatalog } from "../functions/api/corpus.js";
import { executarFerramentaAlfred } from "../functions/api/assistant-tools.js";
import catalog from "../knowledge/corpus-catalog.json" with { type: "json" };

const context = { request: new Request("https://alfred.kimpierre.com.br/api/chat"), env: {} };

test("catálogo humanístico encontra Marx, tradições religiosas e literatura baiana", () => {
  assert.ok(searchCorpusCatalog("Marx Engels").some(item => item.id === "marx-engels"));
  assert.ok(searchCorpusCatalog("Budismo").some(item => item.id === "buddhism"));
  assert.ok(searchCorpusCatalog("literatura da Bahia").some(item => item.id === "bahia-history-literature"));
  assert.ok(searchCorpusCatalog("Nietzsche").some(item => item.id === "nietzsche"));
  assert.equal(searchCorpusCatalog("de e com").length, 0);
  assert.ok(catalog.collections.length >= 12);
});

test("ferramentas do Alfred incluem pesquisa, catálogo e controle doméstico", async () => {
  const { GEMINI_ACCOUNT_TOOLS, normalizarFerramentasOpenAI } = await import("../functions/api/chat.js");
  const names = GEMINI_ACCOUNT_TOOLS.map(tool => tool.name);
  for (const name of ["web_search", "qa_dataset_search", "library_catalog_search", "home_list_devices", "home_control_device"]) {
    assert.ok(names.includes(name), "ferramenta ausente: " + name);
  }
  assert.deepEqual(normalizarFerramentasOpenAI().map(tool => tool.function.name), names);
});

test("pesquisa e catálogo exigem consultas úteis e autenticação da conta", async () => {
  await assert.rejects(() => executarFerramentaAlfred("web_search", { query: "  " }, context), /três caracteres/);
  await assert.rejects(() => executarFerramentaAlfred("qa_dataset_search", { query: "  " }, context), /pergunta para pesquisar/);
  await assert.rejects(() => executarFerramentaAlfred("library_catalog_search", { query: "  " }, context), /autor, tradição, obra ou tema/);
  await assert.rejects(() => executarFerramentaAlfred("web_search", { query: "história" }, context), /Não autenticado/);
  await assert.rejects(() => executarFerramentaAlfred("qa_dataset_search", { query: "história" }, context), /Não autenticado/);
  await assert.rejects(() => executarFerramentaAlfred("library_catalog_search", { query: "Marx" }, context), /Não autenticado/);
});

test("controle doméstico recusa serviços e entidades fora da allowlist", async () => {
  await assert.rejects(
    () => executarFerramentaAlfred("home_control_device", { service: "shell_command.run", entity_id: "shell_command.anything" }, context),
    /Serviço doméstico não permitido/
  );
  await assert.rejects(
    () => executarFerramentaAlfred("home_control_device", { service: "media_player.turn_off", entity_id: "light.sala", confirmed: true }, context),
    /Entidade incompatível/
  );
  await assert.rejects(
    () => executarFerramentaAlfred("home_list_devices", {}, context),
    /Não autenticado/
  );
});

test("controle doméstico não afirma execução quando a origem ou conexão não está autorizada", async () => {
  await assert.rejects(
    () => executarFerramentaAlfred("home_control_device", { service: "media_player.media_play_pause", entity_id: "media_player.chromecast" }, context),
    /Entidade incompatível|Origem não permitida|Não autenticado|Home Assistant não conectado/
  );
});


test("prefetch de QA extrai o tópico explícito e pesquisa em todos os idiomas", async () => {
  const html = await (await import("node:fs/promises")).readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(html, /(?:Natural Questions|dataset de perguntas)/);
  assert.match(html, /const trecho = texto\.match/);
  assert.match(html, /lang=auto&dataset=all&limit=3/);
});
