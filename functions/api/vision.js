import { json, sameOrigin, getUser, rateLimit } from "../_auth.js";

const MODELS = new Set(["gemini-3.5-flash-lite","gemini-3.8-flash"]);
const DEFAULT_MODEL = "gemini-3.5-flash-lite";

function buildVisionInstructions(prompt) {
  const screenTask = /\b(tela|interface|screenshot|captura|print|janela|site|p[aá]gina|aplicativo|app|navegador)\b/i.test(prompt);
  const base = "Você é Alfred, assistente visual. Use exclusivamente pixels efetivamente visíveis na imagem. Nunca invente contagens, tamanhos de memória, estatísticas, dados de sistema, nomes de abas, data, horário, bateria ou estado de funcionamento que não estejam claramente legíveis. Não deduza conteúdo de conversas, histórico ou arquivos a partir de títulos. Diferencie observação de hipótese, declare incertezas e não complete texto ilegível. Não identifique pessoas reais nem infira atributos sensíveis. Seja conciso e útil; não descreva elementos decorativos irrelevantes.";
  if (!screenTask) return base + " Responda diretamente ao pedido, priorizando os elementos relevantes em vez de fazer uma descrição genérica e exaustiva.";
  return base + " O usuário pediu análise de uma tela ou interface. Priorize: (1) o conteúdo principal da tela; (2) problemas, alertas ou estados claramente visíveis; (3) conclusões sustentadas pelos pixels; (4) uma ação prática, somente se houver algo a corrigir. Se não houver problema visível, diga isso brevemente. Não faça inventário de toda a interface nem invente dados ocultos.";
}

export async function onRequestPost({request,env}) {
  const startedAt = Date.now();
  if (!sameOrigin(request)) return json({ error: "Origem não permitida." }, 403);
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, `vision:${user.id}`, 8, 3600);
  if (!rate.ok) return json({ error: "Limite de análises visuais atingido nesta hora." }, 429, rate.headers);
  if (!env.GEMINI_API_KEY) return json({ error: "A análise visual precisa de uma chave Gemini configurada no Cloudflare." }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Pedido inválido." }, 400); }
  const prompt = String(body.prompt || "Descreva a imagem com precisão.").trim().slice(0, 3000);
  const model = MODELS.has(body.model) ? body.model : DEFAULT_MODEL;
  const mime = String(body.mime_type || "");
  const data = String(body.data || "");
  if (!["image/jpeg","image/png","image/webp"].includes(mime)) return json({ error: "Formato aceito: JPEG, PNG ou WebP." }, 400);
  if (!/^[A-Za-z0-9+/]+=*$/.test(data) || data.length < 100 || data.length > 5600000) return json({ error: "Imagem ausente ou maior que aproximadamente 4 MB." }, 413);

  const requestPreparedAt = Date.now();
  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${env.GEMINI_API_KEY}`, {
      method: "POST", signal: AbortSignal.timeout(45000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: buildVisionInstructions(prompt) }] },
        contents: [{ role: "user", parts: [{ text: prompt }, { inline_data: { mime_type: mime, data } }] }],
        generationConfig: {
          maxOutputTokens: /\b(tela|interface|screenshot|captura|print|janela|site|p[aá]gina|aplicativo|app|navegador)\b/i.test(prompt) ? 800 : 600,
          temperature: 0.2,
          thinkingConfig: { thinkingLevel: "MINIMAL" }
        }
      })
    });
    const providerMs = Date.now() - requestPreparedAt;
    const result = await response.json();
    const parseMs = Math.max(0, Date.now() - requestPreparedAt - providerMs);
    const serverTiming = response.headers.get("server-timing");
    const timings = {
      providerMs,
      parseMs,
      totalMs: Date.now() - startedAt,
      imageBytes: Math.round(data.length * 3 / 4),
      imageMime: mime,
      upstreamStatus: response.status,
      serverTiming: serverTiming ? serverTiming.slice(0, 500) : null
    };
    if (!response.ok) return json({ error: result.error?.message || `Gemini respondeu HTTP ${response.status}`, model, timings }, response.status === 429 ? 429 : 502, response.status === 429 && response.headers.get("Retry-After") ? { "Retry-After": response.headers.get("Retry-After") } : {});
    const text = result.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("").trim();
    if (!text) return json({ error: "O modelo não retornou uma análise utilizável.", model, timings, finishReason: result.candidates?.[0]?.finishReason || null }, 502);
    return json({
      ok: true,
      text,
      model,
      usage: result.usageMetadata || null,
      responseId: result.responseId || null,
      finishReason: result.candidates?.[0]?.finishReason || null,
      timings: { ...timings, totalMs: Date.now() - startedAt },
      image_stored: false
    });
  } catch (error) {
    return json({
      error: "Falha ao analisar a imagem.",
      detail: String(error?.message || error).slice(0, 300),
      model,
      timings: { totalMs: Date.now() - startedAt, providerMs: Date.now() - requestPreparedAt }
    }, 502);
  }
}
export async function onRequestOptions() { return new Response(null, { status: 204 }); }
