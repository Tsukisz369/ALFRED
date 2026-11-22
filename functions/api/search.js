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

  // Complemento enciclopédico. Identificado claramente como Wikipédia.
  if (results.length < 5) {
    try {
      const wikiUrl = "https://pt.wikipedia.org/w/api.php?action=query&list=search&srsearch=" + encodeURIComponent(query) + "&format=json&utf8=1&srlimit=5";
      const wikiResponse = await fetch(wikiUrl, {
        headers: { "User-Agent": "AlfredAssistant/1.0 (factual search)" },
        signal: AbortSignal.timeout(7000),
      });
      if (wikiResponse.ok) {
        const wikiData = await wikiResponse.json();
        for (const item of (wikiData.query?.search || [])) {
          add({
            title: item.title,
            snippet: String(item.snippet || "").replace(/<[^>]*>/g, ""),
            url: "https://pt.wikipedia.org/wiki/" + encodeURIComponent(item.title.replace(/ /g, "_")),
            source: "Wikipédia",
          });
        }
      }
    } catch {}
  }

  return new Response(JSON.stringify({
    results: results.slice(0, 8),
    query,
    searched: true,
    sufficientResults: results.length > 0,
    message: results.length ? null : "Nenhum resultado verificável foi encontrado. Não afirme que houve pesquisa bem-sucedida.",
  }), { headers });
}

export async function onRequestOptions() { return new Response(null, { status: 204 }); }
