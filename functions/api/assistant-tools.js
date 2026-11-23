import { onRequestGet as githubGet } from "./github.js";
import { onRequestGet as driveGet } from "./drive.js";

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

export async function executarFerramentaAlfred(name, args = {}, context) {
  if (!context?.request || !context?.env) throw new Error("Contexto autenticado indisponível.");
  if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("Argumentos da ferramenta inválidos.");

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
