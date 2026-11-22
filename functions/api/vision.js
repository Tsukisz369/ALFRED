import { json, sameOrigin, getUser, rateLimit } from "../_auth.js";

const MODELS = new Set(["gemini-3.1-flash-lite","gemini-3.8-flash","gemini-3.5-flash-lite"]);

export async function onRequestPost({request,env}) {
  if (!sameOrigin(request)) return json({ error: "Origem não permitida." }, 403);
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, `vision:${user.id}`, 8, 3600);
  if (!rate.ok) return json({ error: "Limite de análises visuais atingido nesta hora." }, 429);
  if (!env.GEMINI_API_KEY) return json({ error: "A análise visual precisa de uma chave Gemini configurada no Cloudflare." }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Pedido inválido." }, 400); }
  const prompt = String(body.prompt || "Descreva a imagem com precisão.").trim().slice(0, 3000);
  const model = MODELS.has(body.model) ? body.model : "gemini-3.1-flash-lite";
  const mime = String(body.mime_type || "");
  const data = String(body.data || "");
  if (!["image/jpeg","image/png","image/webp"].includes(mime)) return json({ error: "Formato aceito: JPEG, PNG ou WebP." }, 400);
  if (!/^[A-Za-z0-9+/]+=*$/.test(data) || data.length < 100 || data.length > 5600000) return json({ error: "Imagem ausente ou maior que aproximadamente 4 MB." }, 413);
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${env.GEMINI_API_KEY}`, {
      method: "POST", signal: AbortSignal.timeout(45000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: "Você é Alfred. Analise somente o que estiver visualmente sustentado pela imagem. Descreva incertezas; não identifique pessoas reais nem infira atributos sensíveis. Não invente texto ilegível." }] },
        contents: [{ role: "user", parts: [{ text: prompt }, { inline_data: { mime_type: mime, data } }] }],
        generationConfig: { maxOutputTokens: 1800, temperature: 0.2 }
      })
    });
    const result = await response.json();
    if (!response.ok) return json({ error: result.error?.message || `Gemini respondeu HTTP ${response.status}` }, response.status === 429 ? 429 : 502);
    const text = result.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("").trim();
    if (!text) return json({ error: "O modelo não retornou uma análise utilizável." }, 502);
    return json({ ok: true, text, model, usage: result.usageMetadata || null, image_stored: false });
  } catch (error) {
    return json({ error: "Falha ao analisar a imagem.", detail: String(error?.message || error).slice(0, 300) }, 502);
  }
}
export async function onRequestOptions() { return new Response(null, { status: 204 }); }
