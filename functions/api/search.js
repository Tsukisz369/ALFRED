import { json, getUser, rateLimit } from "../_auth.js";

/**
 * Alfred — Pesquisa factual.
 * Usa resultados orgânicos do DuckDuckGo HTML e complementa com a API da Wikipédia.
 * Não transforma respostas vazias em fontes fictícias.
 */
export async function onRequestGet(context) {
  const { request, env } = context;
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);

  const rate = await rateLimit(request, env, `search:${user.id}`, 20, 60);
  if (!rate.ok) return json({ error: "Limite de 20 buscas por minuto atingido. Aguarde um pouco." }, 429);

  const url = new URL(request.url);
  const query = (url.searchParams.get("q") || "").trim().slice(0, 400);
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
  if (!query) return new Response(JSON.stringify({ results: [], query, searched: false }), { headers });

  const results = [];
  const seen = new Set();
  const add = (item) => {
    if (!item?.title || !item?.url || !/^https?:\/\//i.test(item.url)) return;
    const cleanUrl = item.url.split("#")[0];
    if (seen.has(cleanUrl)) return;
    seen.add(cleanUrl);
    results.push({
      title: String(item.title).replace(/\s+/g, " ").trim().slice(0, 220),
      snippet: String(item.snippet || "").replace(/\s+/g, " ").trim().slice(0, 900),
      url: cleanUrl,
      source: item.source || new URL(cleanUrl).hostname,
    });
  };

  // Pesquisa orgânica: título, URL e trecho vêm do resultado real do mecanismo.
  try {
    const ddg = await fetch("https://html.duckduckgo.com/html/?q=" + encodeURIComponent(query) + "&kl=br-pt", {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; AlfredAssistant/1.0)" },
      signal: AbortSignal.timeout(9000),
    });
    if (ddg.ok) {
      const html = await ddg.text();
      const blocks = html.match(/<div[^>]*class="[^"]*result[^"]*"[^>]*>[\s\S]*?(?=<div[^>]*class="[^"]*result[^"]*"|<\/body>)/gi) || [];
      for (const block of blocks) {
        const link = block.match(/<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
        if (!link) continue;
        let target = link[1].replace(/&amp;/g, "&");
        try {
          const parsed = new URL(target, "https://duckduckgo.com");
          const redirected = parsed.searchParams.get("uddg");
          if (redirected) target = decodeURIComponent(redirected);
        } catch {}
        const title = link[2].replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
        const snippetMatch = block.match(/<(?:a|div)[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div)>/i);
        const snippet = snippetMatch?.[1]?.replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">") || "";
        add({ title, snippet, url: target, source: "DuckDuckGo" });
        if (results.length >= 8) break;
      }
    }
  } catch {}

  // Não inserir resultados enciclopédicos genéricos como preenchimento.
  // Uma busca sem resultados relevantes deve permanecer vazia, nunca receber links aleatórios.
  const normalizar = value => String(value || "").toLocaleLowerCase("pt-BR")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ");
  const stopwords = new Set(["que","como","qual","quais","quem","quando","onde","para","por","com","uma","uns","das","dos","de","da","do","em","no","na","nos","nas","e","ou","a","o","as","os","um","ser","foi","sao","sua","seu","sobre","lista","liste","todos","todas","ordem","cronologica"]);
  const termos = normalizar(query).split(/\s+/).filter(t => t.length > 2 && !stopwords.has(t));
  const ranqueados = results.map(item => {
    const titulo = normalizar(item.title);
    const trecho = normalizar(item.snippet);
    const correspondentes = termos.filter(t => titulo.includes(t) || trecho.includes(t));
    const pontos = termos.reduce((total,t) => total + (titulo.includes(t) ? 3 : trecho.includes(t) ? 1 : 0), 0);
    const cobertura = termos.length ? correspondentes.length / termos.length : 1;
    return { ...item, relevance: termos.length ? Number((pontos / (termos.length * 3)).toFixed(3)) : 1, coverage: Number(cobertura.toFixed(3)), _matches: correspondentes.length };
  }).filter(item => !termos.length || (item._matches > 0 && item.coverage >= 0.2))
    .sort((a,b) => b.relevance - a.relevance);
  const consultaJuridica = /\\b(process(ar|o)|indeniza(c|ç)(a|ã)o|juiz|juizado|advogad|defensoria|direito|lei|processo|reclama(c|ç)(a|ã)o|procon|consumidor|empresa|contrato|crime|delegacia)\\b/i.test(query);
  const dominiosJuridicos = /(^|\\.)((gov\\.br)|(jus\\.br)|(planalto\\.gov\\.br)|(cnj\\.jus\\.br)|(stj\\.jus\\.br)|(stf\\.jus\\.br)|(mp\\.br)|(def\\.br)|(defensoria\\.ba\\.def\\.br)|(consumidor\\.gov\\.br))$/i;
  const finais = ranqueados.filter(item => {
    if (item.relevance < 0.45 || item.coverage < 0.4) return false;
    if (consultaJuridica) {
      let host = "";
      try { host = new URL(item.url).hostname.replace(/^www\\./i, ""); } catch { return false; }
      return dominiosJuridicos.test(host);
    }
    return true;
  }).slice(0,8).map(({_matches,...item})=>item);

  return new Response(JSON.stringify({
    results: finais,
    query,
    searched: true,
    sufficientResults: finais.length > 0,
    message: finais.length ? null : (consultaJuridica
      ? "A pesquisa não encontrou fontes jurídicas institucionais suficientemente relacionadas. Não foram anexados links genéricos ou enciclopédicos."
      : "A pesquisa não encontrou resultados com correspondência suficiente com os termos da consulta. Reformule ou forneça uma fonte; não complete com resultados aleatórios."),
  }), { headers });
}

export async function onRequestOptions() { return new Response(null, { status: 204 }); }
