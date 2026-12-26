import { json, sameOrigin, rateLimit } from "../_auth.js";

const LANGUAGES = new Set(["en","es","fr","de","it","ja","ko","zh-CN","zh-TW","ar","hi","bn","ru","uk","nl","pl","tr","sv","no","da","fi","el","he","th","vi","id","ms","fil","sw","ro","cs","hu","bg","ca","fa","ur"]);

function googleText(data) {
  const parts = Array.isArray(data?.[0]) ? data[0] : [];
  return parts.map(part => String(part?.[0] || "")).join("").trim();
}

function validTexts(texts) {
  return Array.isArray(texts) && texts.length >= 1 && texts.length <= 24 &&
    texts.every(text => typeof text === "string" && text.trim() && text.length <= 900) &&
    texts.reduce((sum, text) => sum + text.length, 0) <= 3500;
}

async function googleTranslateWithRetry(url, fetchImpl) {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetchImpl(url, { signal: AbortSignal.timeout(7000) });
      if (!response.ok) {
        const error = new Error("Google Translate HTTP " + response.status);
        error.status = response.status;
        throw error;
      }
      const value = googleText(await response.json());
      if (!value) {
        const error = new Error("Google Translate returned an empty segment");
        error.retryable = true;
        throw error;
      }
      return value;
    } catch (error) {
      lastError = error;
      const status = Number(error?.status);
      const retryable = error?.retryable === true || !Number.isFinite(status) ||
        status === 408 || status === 425 || status === 429 || status >= 500;
      if (!retryable || attempt === 1) break;
      await new Promise(resolve => setTimeout(resolve, 180 * (attempt + 1)));
    }
  }
  throw lastError || new Error("Google Translate failed");
}

export async function traduzirLoteGoogle(texts, target, fetchImpl = fetch) {
  const translations = Array(texts.length);
  const failedIndices = [];
  let next = 0;
  let failed = 0;
  const worker = async () => {
    while (true) {
      const index = next++;
      if (index >= texts.length) return;
      const original = texts[index];
      if (!/[\p{L}]/u.test(original)) {
        translations[index] = original;
        continue;
      }
      try {
        const url = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=" +
          encodeURIComponent(target) + "&dt=t&q=" + encodeURIComponent(original);
        translations[index] = await googleTranslateWithRetry(url, fetchImpl);
      } catch {
        translations[index] = original;
        failed++;
        failedIndices.push(index);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, texts.length) }, () => worker()));
  return { translations, failed, failedIndices: failedIndices.sort((a, b) => a - b) };
}
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "Origem não permitida." }, 403);
  const limit = await rateLimit(request, env, "translate", 80, 60);
  if (!limit.ok) return json({ error: "Limite temporário de tradução atingido." }, 429, limit.headers);

  let body;
  try { body = await request.json(); } catch { return json({ error: "Solicitação inválida." }, 400); }
  const target = String(body?.target || "");
  const texts = body?.texts;
  if (!LANGUAGES.has(target) || !validTexts(texts)) {
    return json({ error: "Textos ou idioma fora dos limites permitidos." }, 400);
  }

  const result = await traduzirLoteGoogle(texts, target);
  if (result.failed === texts.length) {
    return json({ error: "O serviço público de tradução está temporariamente indisponível.", translations: result.translations, failed: result.failed, failedIndices: result.failedIndices, provider: "google-translate" }, 503);
  }
  return json({
    translations: result.translations,
    failed: result.failed,
    failedIndices: result.failedIndices,
    provider: "google-translate",
  });
}

export async function onRequestOptions() {
  return new Response(null, { status: 204 });
}
