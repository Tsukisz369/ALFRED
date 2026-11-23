import { onRequestGet as githubGet } from "./github.js";
import { onRequestGet as driveGet } from "./drive.js";
import { searchWeb } from "../_web-search.js";

const MAX_TOOL_OUTPUT = 24000;
const HF_API = "https://datasets-server.huggingface.co";

async function callAccountGet(handler, path, context) {
  const url = new URL(path, context.request.url);
  const request = new Request(url, { method: "GET", headers: context.request.headers });
  const response = await handler({ request, env: context.env });
  let data = {};
  try { data = await response.json(); } catch {}
  if (!response.ok) throw new Error(data.error || data.detail || "A integração recusou a consulta.");
  return data;
}

function textFromValue(value) {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(textFromValue).filter(Boolean).join("; ");
  if (value && typeof value === "object") {
    const preferred = ["text", "answer", "value", "content", "short_answer", "long_answer"];
    for (const key of preferred) if (value[key] != null) {
      const result = textFromValue(value[key]);
      if (result) return result;
    }
    return Object.values(value).map(textFromValue).filter(Boolean).join("; ");
  }
  return value == null ? "" : String(value);
}

async function searchQaDataset(dataset, query, language) {
  const splitResponse = await fetch(HF_API + "/splits?dataset=" + encodeURIComponent(dataset), {
    headers: { Accept: "application/json" }, signal: AbortSignal.timeout(12000)
  });
  const splitData = await splitResponse.json().catch(() => ({}));
  if (!splitResponse.ok || !Array.isArray(splitData.splits)) {
    throw new Error(splitData.error || "O Dataset Viewer não disponibilizou os metadados deste conjunto.");
  }
  const splits = splitData.splits;
  const preferred = dataset === "apple/mkqa"
    ? splits.find(item => /(^|[_-])pt([_-]|$)|portugu/i.test(item.config || ""))
    : splits.find(item => /nq.?open/i.test(item.config || ""));
  const selected = preferred || splits.find(item => item.split === "train") || splits[0];
  if (!selected?.config || !selected?.split) throw new Error("Não foi possível identificar a configuração de pesquisa.");
  const params = new URLSearchParams({
    dataset, config: selected.config, split: selected.split, query, offset: "0", length: "5"
  });
  const response = await fetch(HF_API + "/search?" + params, {
    headers: { Accept: "application/json" }, signal: AbortSignal.timeout(18000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "A pesquisa neste conjunto não está disponível no Dataset Viewer.");
  const rows = (data.rows || []).map(item => item.row || {});
  return {
    dataset, config: selected.config, split: selected.split,
    license: dataset === "apple/mkqa" ? "CC-BY-3.0" : "CC-BY-SA-3.0",
    totalMatches: Number(data.num_rows_total || rows.length),
    results: rows.map((row, index) => {
      const question = row.question || row.question_text || row.queries?.[language] || row.queries?.pt || row.queries?.en || row.query || "";
      const answer = row.answer || row.answers?.[language] || row.answers?.pt || row.answers?.en || row.short_answer || row.long_answer || "";
      return { id: itemId(row, index), question: textFromValue(question).slice(0, 1000), answer: textFromValue(answer).slice(0, 2200) };
    }).filter(item => item.question || item.answer)
  };
}
function itemId(row, index) {
  return String(row.example_id ?? row.id ?? row.question_id ?? index).slice(0, 120);
}

export async function executarFerramentaAlfred(name, args = {}, context) {
  if (!context?.request || !context?.env) throw new Error("Contexto autenticado indisponível.");
  if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("Argumentos da ferramenta inválidos.");

  if (name === "web_search") {
    const query = String(args.query || "").trim().slice(0, 400);
    if (query.length < 3) throw new Error("Informe uma consulta de pesquisa com pelo menos três caracteres.");
    return await searchWeb(query);
  }
  if (name === "qa_dataset_search") {
    const query = String(args.query || "").trim().slice(0, 300);
    if (query.length < 3) throw new Error("Informe uma pergunta para pesquisar nos conjuntos de QA.");
    const language = String(args.language || "pt").toLowerCase().slice(0, 5);
    const datasets = await Promise.allSettled([
      searchQaDataset("apple/mkqa", query, language),
      searchQaDataset("google-research-datasets/natural-questions", query, language)
    ]);
    return {
      notice: "Resultados de benchmarks de perguntas e respostas. Use como evidência auxiliar, não como verdade atual ou resposta garantida.",
      sources: [
        { dataset: "apple/mkqa", url: "https://huggingface.co/datasets/apple/mkqa", license: "CC-BY-3.0" },
        { dataset: "google-research-datasets/natural-questions", url: "https://github.com/google-research-datasets/natural-questions", license: "CC-BY-SA-3.0" }
      ],
      results: datasets.map((item, index) => item.status === "fulfilled"
        ? item.value
        : { dataset: index === 0 ? "apple/mkqa" : "google-research-datasets/natural-questions", error: String(item.reason?.message || item.reason).slice(0, 300) })
    };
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
