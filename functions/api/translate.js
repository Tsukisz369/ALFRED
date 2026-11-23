import { json, sameOrigin, rateLimit } from "../_auth.js";

const LANGUAGES = new Set(["en","es","fr","de","it","ja","ko","zh-CN","zh-TW","ar","hi","bn","ru","uk","nl","pl","tr","sv","no","da","fi","el","he","th","vi","id","ms","fil","sw","ro","cs","hu","bg","ca","fa","ur"]);

function googleSegments(data) {
  return (Array.isArray(data?.[0]) ? data[0] : []).map(part => String(part?.[0] || "")).join("").split("\n");
}

function validTexts(texts) {
  return Array.isArray(texts) && texts.length >= 1 && texts.length <= 24 &&
    texts.every(text => typeof text === "string" && text.trim() && text.length <= 900) &&
    texts.reduce((sum, text) => sum + text.length, 0) <= 3500;
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "Origem não permitida." }, 403);
  const limit = await rateLimit(request, env, "translate", 80, 60);
  if (!limit.ok) return json({ error: "Limite temporário de tradução atingido." }, 429);

  let body;
  try { body = await request.json(); } catch { return json({ error: "Solicitação inválida." }, 400); }
  const target = String(body?.target || "");
  const texts = body?.texts;
  if (!LANGUAGES.has(target) || !validTexts(texts)) {
    return json({ error: "Textos ou idioma fora dos limites permitidos." }, 400);
  }

  const joined = texts.join("\n");
  try {
    const url = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=" +
      encodeURIComponent(target) + "&dt=t&q=" + encodeURIComponent(joined);
    const response = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error("Google Translate HTTP " + response.status);
    const data = await response.json();
    const translations = googleSegments(data);
    if (translations.length !== texts.length || translations.some(value => !value.trim())) {
      throw new Error("O tradutor não preservou os segmentos.");
    }
    return json({ translations, provider: "google-translate" });
  } catch (googleError) {
    try {
      const translations = await Promise.all(texts.map(async text => {
        const url = "https://api.mymemory.translated.net/get?q=" + encodeURIComponent(text) +
          "&langpair=pt|" + encodeURIComponent(target);
        const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
        if (!response.ok) throw new Error("MyMemory HTTP " + response.status);
        const data = await response.json();
        const value = String(data?.responseData?.translatedText || "").trim();
        if (!value) throw new Error("Tradução vazia.");
        return value;
      }));
      return json({ translations, provider: "mymemory" });
    } catch {
      return json({ error: "Os serviços públicos de tradução estão temporariamente indisponíveis." }, 503);
    }
  }
}

export async function onRequestOptions() {
  return new Response(null, { status: 204 });
}
