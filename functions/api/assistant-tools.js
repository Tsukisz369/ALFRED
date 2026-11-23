import { onRequestGet as githubGet } from "./github.js";
import { onRequestGet as driveGet } from "./drive.js";
import { onRequestGet as searchGet } from "./search.js";
import { onRequestGet as qaGet } from "./qa.js";
import { onRequestGet as corpusGet } from "./corpus.js";
import { onRequestGet as homeGet, onRequestPost as homePost } from "./home.js";

const MAX_TOOL_OUTPUT = 24000;

async function callAccountGet(handler, path, context) {
  const url = new URL(path, context.request.url);
  const request = new Request(url, { method: "GET", headers: context.request.headers });
  const response = await handler({ request, env: context.env });
  let data = {};
  try { data = await response.json(); } catch {}
  if (!response.ok) throw new Error(data.error || data.detail || "A integração recusou a consulta.");
  return data;
}

async function callAccountPost(handler, path, body, context) {
  const url = new URL(path, context.request.url);
  const headers = new Headers(context.request.headers);
  headers.set("Content-Type", "application/json");
  const request = new Request(url, { method: "POST", headers, body: JSON.stringify(body) });
  const response = await handler({ request, env: context.env });
  let data = {};
  try { data = await response.json(); } catch {}
  if (!response.ok) throw new Error(data.error || data.detail || "A integração recusou o comando.");
  return data;
}

const HOME_SERVICES = new Set([
  "media_player.turn_on", "media_player.turn_off", "media_player.media_play_pause",
  "media_player.media_stop", "media_player.volume_set", "media_player.select_source",
  "remote.turn_on", "remote.turn_off", "light.turn_on", "light.turn_off",
  "switch.turn_on", "switch.turn_off"
]);

export async function executarFerramentaAlfred(name, args = {}, context) {
  if (!context?.request || !context?.env) throw new Error("Contexto autenticado indisponível.");
  if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("Argumentos da ferramenta inválidos.");

  if (name === "web_search") {
    const query = String(args.query || "").trim().slice(0, 300);
    if (query.length < 3) throw new Error("Informe uma consulta de pesquisa com pelo menos três caracteres.");
    return callAccountGet(searchGet, "/api/search?q=" + encodeURIComponent(query), context);
  }
  if (name === "qa_dataset_search") {
    const query = String(args.query || "").trim().slice(0, 300);
    if (query.length < 3) throw new Error("Informe uma pergunta para pesquisar na base de QA.");
    const language = String(args.language || "pt").toLowerCase().slice(0, 8);
    return callAccountGet(qaGet, "/api/qa?q=" + encodeURIComponent(query) + "&lang=" + encodeURIComponent(language) + "&limit=5", context);
  }
  if (name === "library_catalog_search") {
    const query = String(args.query || "").trim().slice(0, 300);
    if (query.length < 3) throw new Error("Informe autor, tradição, obra ou tema para pesquisar no catálogo.");
    return callAccountGet(corpusGet, "/api/corpus?q=" + encodeURIComponent(query) + "&limit=8", context);
  }
  if (name === "home_list_devices") {
    return callAccountGet(homeGet, "/api/home?action=entities", context);
  }
  if (name === "home_control_device") {
    const service = String(args.service || "");
    const entityId = String(args.entity_id || "");
    if (!HOME_SERVICES.has(service)) throw new Error("Serviço doméstico não permitido.");
    if (!/^(media_player|remote|light|switch)\.[a-z0-9_]+$/.test(entityId) || entityId.split(".")[0] !== service.split(".")[0]) {
      throw new Error("Entidade incompatível com o serviço solicitado.");
    }
    const body = { action: "call", service, entity_id: entityId, confirmed: args.confirmed === true };
    if (service === "media_player.volume_set") {
      const volume = Number(args.volume_level);
      if (!Number.isFinite(volume) || volume < 0 || volume > 1) throw new Error("Volume deve estar entre 0 e 1.");
      body.volume_level = volume;
    }
    if (service === "media_player.select_source") {
      const source = String(args.source || "").trim().slice(0, 100);
      if (!source) throw new Error("Informe a fonte de mídia.");
      body.source = source;
    }
    return callAccountPost(homePost, "/api/home", body, context);
  }
  if (name === "github_list_files") {
    const data = await callAccountGet(githubGet, "/api/github?tree=1", context);
    if (!Array.isArray(data.files)) throw new Error(data.error || "GitHub não está conectado a esta conta.");
    return { repository: data.repository, branch: data.branch, files: data.files.slice(0, 100).map(file => ({ path: file.path, size: file.size })), truncated: data.truncated || data.files.length > 100 };
  }
  if (name === "github_read_file") {
    const path = String(args.path || "").trim();
    if (!path || path.length > 400 || path.startsWith("/") || path.split("/").some(segment => !segment || segment === "." || segment === "..")) throw new Error("Informe um caminho relativo válido para o arquivo.");
    const data = await callAccountGet(githubGet, "/api/github?path=" + encodeURIComponent(path), context);
    if (!data.file?.content) throw new Error(data.error || "Não foi possível ler o arquivo GitHub.");
    return { repository: data.file.repository, branch: data.file.branch, path: data.file.path, content: String(data.file.content).slice(0, MAX_TOOL_OUTPUT), truncated: String(data.file.content).length > MAX_TOOL_OUTPUT };
  }
  if (name === "drive_list_files") {
    const data = await callAccountGet(driveGet, "/api/drive?action=list", context);
    if (!Array.isArray(data.files)) throw new Error(data.error || "Google Drive não está conectado a esta conta.");
    return { files: data.files.slice(0, 60).map(file => ({ id: file.id, name: file.name, mimeType: file.mimeType, size: file.size, modifiedTime: file.modifiedTime })), truncated: data.files.length > 60 };
  }
  if (name === "drive_read_file") {
    const id = String(args.id || "").trim();
    if (!id || id.length > 200) throw new Error("Informe um ID de arquivo válido.");
    const data = await callAccountGet(driveGet, "/api/drive?action=read&id=" + encodeURIComponent(id), context);
    if (!data.file?.content) throw new Error(data.error || "Não foi possível ler o arquivo do Drive.");
    return { name: data.file.name, mimeType: data.file.mimeType, content: String(data.file.content).slice(0, MAX_TOOL_OUTPUT), truncated: Boolean(data.file.truncated) || String(data.file.content).length > MAX_TOOL_OUTPUT };
  }
  throw new Error("Ferramenta não reconhecida ou não permitida.");
}
