import { json, getUser, rateLimit } from "../_auth.js";

function decodeXml(value) {
  return String(value || "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}
async function youtube(url) {
  const response = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(12000) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || "YouTube Data API respondeu HTTP " + response.status);
  return data;
}
export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, "youtube:" + user.id, 30, 60);
  if (!rate.ok) return json({ error: "Limite de consultas ao YouTube atingido." }, 429, rate.headers);
  if (!env.YOUTUBE_API_KEY) return json({ configured: false, status: "not_configured", missing: ["YOUTUBE_API_KEY"] });
  const url = new URL(request.url), action = url.searchParams.get("action") || "search";
  try {
    if (action === "search") {
      const q = String(url.searchParams.get("q") || "").trim().slice(0, 180);
      if (q.length < 2) return json({ error: "Informe pelo menos dois caracteres para pesquisar no YouTube." }, 400);
      const max = Math.max(1, Math.min(15, Number(url.searchParams.get("limit")) || 10));
      const result = await youtube("https://www.googleapis.com/youtube/v3/search?" + new URLSearchParams({ key: env.YOUTUBE_API_KEY, part: "snippet", type: "video", maxResults: String(max), q, safeSearch: "moderate" }));
      const ids = (result.items || []).map(x => x.id?.videoId).filter(Boolean);
      let details = [];
      if (ids.length) {
        const data = await youtube("https://www.googleapis.com/youtube/v3/videos?" + new URLSearchParams({ key: env.YOUTUBE_API_KEY, part: "snippet,contentDetails,statistics", id: ids.join(",") }));
        details = data.items || [];
      }
      return json({ results: details.map(item => ({ id: item.id, title: item.snippet?.title || "", channel: item.snippet?.channelTitle || "", publishedAt: item.snippet?.publishedAt || null, description: String(item.snippet?.description || "").slice(0, 1200), duration: item.contentDetails?.duration || null, views: item.statistics?.viewCount || null, url: "https://www.youtube.com/watch?v=" + item.id, thumbnail: item.snippet?.thumbnails?.medium?.url || item.snippet?.thumbnails?.default?.url || null })), source: "YouTube Data API v3" });
    }
    if (action === "transcript") {
      const id = String(url.searchParams.get("id") || "");
      if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return json({ error: "ID de vídeo inválido." }, 400);
      const listResponse = await fetch("https://www.youtube.com/api/timedtext?type=list&v=" + encodeURIComponent(id), { signal: AbortSignal.timeout(10000) });
      const list = await listResponse.text();
      const languages = [...list.matchAll(/<track[^>]*lang_code="([^"]+)"[^>]*>/g)].map(m => m[1]);
      const lang = languages.find(x => x.toLowerCase().startsWith("pt")) || languages.find(x => x.toLowerCase().startsWith("en")) || languages[0];
      if (!lang) return json({ error: "Este vídeo não disponibiliza uma legenda pública acessível pela interface de legendas do YouTube.", transcriptAvailable: false }, 404);
      const response = await fetch("https://www.youtube.com/api/timedtext?" + new URLSearchParams({ v: id, lang }), { signal: AbortSignal.timeout(12000) });
      const xml = await response.text();
      const transcript = [...xml.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map(m => decodeXml(m[1])).join(" ").replace(/\s+/g, " ").trim();
      if (!transcript) return json({ error: "A legenda existe, mas o YouTube não entregou texto legível.", transcriptAvailable: false }, 404);
      return json({ id, language: lang, transcript: transcript.slice(0, 40000), truncated: transcript.length > 40000, source: "legenda pública do YouTube" });
    }
    return json({ error: "Ação YouTube desconhecida." }, 400);
  } catch (error) { return json({ error: "Falha na integração YouTube.", detail: String(error.message || error).slice(0, 240) }, 502); }
}
