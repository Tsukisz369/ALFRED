function short(value, max = 260) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

function list(items, mapper, max = 4) {
  return (Array.isArray(items) ? items : []).slice(0, max).map(mapper).filter(Boolean);
}

export function resumirResultadoFerramenta(name, result) {
  if (!result || typeof result !== "object") return short(result, 500);
  if (result.error) return "Falha: " + short(result.error, 700);

  if (name === "web_search") {
    const results = Array.isArray(result.results) ? result.results : [];
    const engines = Array.isArray(result.researchSources) ? result.researchSources : [];
    const sources = list(results, item => short(item.title, 180) + (item.url ? " — " + short(item.url, 220) : ""), 5);
    const failed = engines.filter(item => item.configured && !item.ok).map(item => item.name);
    return [
      results.length + " resultado(s) após filtro de relevância.",
      sources.join(" | "),
      failed.length ? "Fontes com falha: " + failed.join(", ") : "",
      result.message || "",
    ].filter(Boolean).join(" ");
  }

  if (name === "qa_dataset_search") {
    const status = result.datasetStatus || {};
    const examples = list(result.examples, item => "[" + short(item.dataset, 40) + "/" + short(item.language, 12) + "] " + short(item.question, 180) + " → " + short(item.answer, 220), 3);
    const counts = Object.entries(status.counts || {}).map(([dataset, count]) => dataset + ": " + count).join(", ");
    return [
      status.message || (status.loaded ? "Dataset importado." : "Estado da importação não informado."),
      "Registros por dataset: " + (counts || "nenhum"),
      "Correspondências: " + Number(result.resultCount ?? examples.length),
      examples.join(" | "),
    ].filter(Boolean).join(" ");
  }

  if (name === "library_catalog_search") {
    const collections = list(result.collections, item => {
      const sources = list(item.sources, source => short(source.title, 140), 4);
      return short(item.id, 80) + " — " + short(item.label, 160) + (sources.length ? " [fontes: " + sources.join("; ") + "]" : "");
    }, 8);
    return collections.length ? collections.join(" | ") : "Nenhuma coleção relevante encontrada.";
  }

  if (name === "context7_resolve_library") {
    const libraries = list(result.libraries, item => short(item.id, 160) + " — " + short(item.title, 180), 6);
    return libraries.length ? "Bibliotecas localizadas: " + libraries.join(" | ") : "Consulta concluída, mas Context7 não retornou bibliotecas.";
  }

  if (name === "context7_query_docs") {
    const code = list(result.codeSnippets, item => short(item.title || "Exemplo de código", 120) + (item.code ? ": " + short(item.code, 260) : ""), 3);
    const info = list(result.infoSnippets, item => short(item.title, 120) + ": " + short(item.content, 240), 4);
    return [
      "Biblioteca: " + short(result.libraryId || "não informada", 160),
      "Versão: " + short(result.version || "não informada", 60),
      "Trechos de código: " + (result.codeSnippets?.length || 0),
      "Trechos documentais: " + (result.infoSnippets?.length || 0),
      code.join(" | "),
      info.join(" | "),
    ].filter(Boolean).join(" — ");
  }

  if (name === "github_read_file") return "Arquivo: " + short(result.path, 300) + (result.truncated ? " (conteúdo truncado)" : "");
  if (name === "github_review_pr") return "PR: " + short(result.pullRequest?.title || result.pullRequest?.number || "não identificada") + "; arquivos alterados: " + Number(result.totalChangedFiles || 0);
  if (name === "github_security_scan") return "Arquivos analisados: " + Number(result.scannedFiles || 0) + "; achados: " + Number(result.findings?.length || 0);
  if (name === "home_list_devices") return "Dispositivos/entidades retornados: " + Number(result.entities?.length || result.devices?.length || 0);
  if (name === "home_control_device") return short(result.message || result.status || "Comando processado; consulte o estado retornado.", 500);

  return "Consulta concluída. Campos retornados: " + Object.keys(result).slice(0, 12).join(", ");
}
