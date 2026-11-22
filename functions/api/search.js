import { json, getUser, rateLimit } from "../_auth.js";
/**
 * Alfred — Worker Backend
 * Arquivo: functions/api/search.js
 *
 * Rota: GET /api/search?q=<query>
 * Busca via DuckDuckGo Instant Answer API (sem chave, CORS-safe no Worker)
 */

export async function onRequestGet(context) {
  const { request, env } = context;
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, `search:${user.id}`, 20, 60);
  if (!rate.ok) return json({ error: "Limite de 20 buscas por minuto atingido. Aguarde um pouco." }, 429);
  const url = new URL(request.url);
  const query = url.searchParams.get("q");

  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };

  if (!query) {
    return new Response(JSON.stringify({ results: [] }), { headers });
  }

  try {
    // DuckDuckGo Instant Answer — sem autenticação
    const ddgUrl = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1&kl=br-pt`;
    const r = await fetch(ddgUrl, {
      headers: { "User-Agent": "Alfred-Butler/1.0 (kimpierre.com.br)" },
    });
    const data = await r.json();

    const results = [];

    // Resposta principal
    if (data.AbstractText) {
      results.push({
        title:   data.Heading || query,
        snippet: data.AbstractText,
        url:     data.AbstractURL,
        source:  data.AbstractSource,
      });
    }

    // Definição direta
    if (data.Definition) {
      results.push({
        title:   "Definição",
        snippet: data.Definition,
        url:     data.DefinitionURL,
        source:  data.DefinitionSource,
      });
    }

    // Resposta direta (calculadora, conversões etc.)
    if (data.Answer) {
      results.push({
        title:   "Resposta direta",
        snippet: data.Answer,
        url:     null,
        source:  "DuckDuckGo",
      });
    }

    // Tópicos relacionados
    if (data.RelatedTopics) {
      data.RelatedTopics.slice(0, 5).forEach(t => {
        if (t.Text && t.FirstURL) {
          results.push({
            title:   t.Text.split(" - ")[0].slice(0, 80),
            snippet: t.Text,
            url:     t.FirstURL,
            source:  "DuckDuckGo",
          });
        }
      });
    }

    if (results.length < 5) {
      try {
        const wikiUrl = "https://pt.wikipedia.org/w/api.php?action=query&list=search&srsearch=" + encodeURIComponent(query) + "&format=json&utf8=1&srlimit=5";
        const wikiResponse = await fetch(wikiUrl, { headers: { "User-Agent": "AlfredAssistant/1.0" } });
        if (wikiResponse.ok) {
          const wikiData = await wikiResponse.json();
          for (const item of (wikiData.query?.search || [])) {
            if (results.length >= 5) break;
            results.push({ title: item.title, snippet: String(item.snippet || "").replace(/<[^>]*>/g, ""), url: "https://pt.wikipedia.org/wiki/" + encodeURIComponent(item.title.replace(/ /g, "_")), source: "Wikipédia" });
          }
        }
      } catch {}
    }

    return new Response(JSON.stringify({ results, query }), { headers });
  } catch (err) {
    return new Response(JSON.stringify({ results: [], error: err.message }), { headers });
  }
}

export async function onRequestOptions() { return new Response(null, { status: 204 }); }
