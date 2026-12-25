import { normalizarBaseOmniRoute, normalizarChaveOmniRoute } from "./_chat-omniroute.js";
import { resolverModeloCloudflare } from "./_cloudflare-ai.js";
function extractText(payload, provider) {
  if (provider === "gemini") return (payload?.candidates?.[0]?.content?.parts || []).map(part => part?.text || "").join("");
  if (provider === "cohere") return payload?.delta?.message?.content?.text || payload?.delta?.text || payload?.text || "";
  return payload?.choices?.[0]?.delta?.content || payload?.choices?.[0]?.message?.content || payload?.response || payload?.text || payload?.delta?.text || "";
}
function extractUsage(payload) {
  const usage = payload?.usage || payload?.usageMetadata || {};
  return { totalTokens: Number(usage.total_tokens || usage.totalTokenCount || 0), promptTokens: Number(usage.prompt_tokens || usage.promptTokenCount || 0), completionTokens: Number(usage.completion_tokens || usage.candidatesTokenCount || 0), finishReason: payload?.choices?.[0]?.finish_reason || payload?.candidates?.[0]?.finishReason || payload?.finish_reason || null };
}
export function parseProviderSseFrame(frame, provider) {
  const data = String(frame || "").split(/\r?\n/).filter(line => line.startsWith("data:")).map(line => line.slice(5).trim()).join("\n");
  if (!data) return { done: false, text: "", usage: null };
  if (data === "[DONE]") return { done: true, text: "", usage: null };
  let payload; try { payload = JSON.parse(data); } catch { return { done: false, text: "", usage: null }; }
  const type = String(payload?.type || payload?.event || "");
  if (type === "message-end" || type === "message_stop" || type === "content-end") return { done: true, text: "", usage: extractUsage(payload) };
  return { done: false, text: String(extractText(payload, provider) || ""), usage: extractUsage(payload) };
}
function buildRequest(provider, model, key, env, messages, system, maxOutputTokens) {
  const history = []; if (system) history.push({ role: "system", content: String(system).slice(0, 30000) });
  history.push(...messages.map(item => ({ role: item.role, content: item.content })));
  if (provider === "gemini") {
    return { url: "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(model) + ":streamGenerateContent?alt=sse", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body: { contents: messages.map(item => ({ role: item.role === "assistant" ? "model" : "user", parts: [{ text: item.content }] })), systemInstruction: system ? { parts: [{ text: system }] } : undefined, generationConfig: { maxOutputTokens, temperature: 0.2 } } };
  }
  if (provider === "cohere") return { url: "https://api.cohere.com/v2/chat", headers: { "Content-Type": "application/json", Authorization: "Bearer " + key }, body: { model, messages: history, max_tokens: maxOutputTokens, temperature: 0.2, stream: true } };
  if (provider === "minimax") {
    const msgs = []; if (system) msgs.push({ role: "system", name: "alfred_sys", content: system });
    messages.forEach(item => msgs.push({ ...item, name: item.role === "assistant" ? "alfred" : "user" }));
    return { url: "https://api.minimax.io/v1/text/chatcompletion_v2", headers: { "Content-Type": "application/json", Authorization: "Bearer " + key }, body: { model, messages: msgs, max_tokens: maxOutputTokens, temperature: 0.2, stream: true } };
  }
  let url = ""; const headers = { "Content-Type": "application/json" };
  if (provider === "groq") { url = "https://api.groq.com/openai/v1/chat/completions"; headers.Authorization = "Bearer " + key; }
  else if (provider === "openrouter") { url = "https://openrouter.ai/api/v1/chat/completions"; headers.Authorization = "Bearer " + normalizarChaveOmniRoute(key); headers["HTTP-Referer"] = "https://www.kimpierre.com.br/alfred"; headers["X-Title"] = "Alfred Butler"; }
  else if (provider === "omniroute") { url = normalizarBaseOmniRoute(env.OMNIROUTE_BASE_URL) + "/chat/completions"; headers.Authorization = "Bearer " + normalizarChaveOmniRoute(key); headers["HTTP-Referer"] = "https://alfred.kimpierre.com.br"; headers["X-Title"] = "Alfred Butler"; }
  else if (provider === "venice") { const base = new URL(env.VENICE_BASE_URL || "https://api.venice.ai/api/v1"); if (base.protocol !== "https:" || base.username || base.password || base.search || base.hash) throw new Error("VENICE_BASE_URL deve ser HTTPS e não pode conter credenciais."); url = base.toString().replace(/\/+$/, "") + (base.pathname.replace(/\/+$/, "").endsWith("/v1") ? "/chat/completions" : "/v1/chat/completions"); headers.Authorization = "Bearer " + key; }
  else if (provider === "openai_compatible") { const base = new URL(env.ALFRED_OPENAI_COMPATIBLE_BASE_URL); url = base.toString().replace(/\/+$/, "") + (base.pathname.replace(/\/+$/, "").endsWith("/v1") ? "/chat/completions" : "/v1/chat/completions"); headers.Authorization = "Bearer " + key; }
  else return null;
  return { url, headers, body: { model, messages: history, max_tokens: maxOutputTokens, temperature: 0.2, stream: true, stream_options: { include_usage: true } } };
}
export async function openProviderTextStream({ provider, model, key, env, AI, messages, system, maxOutputTokens }) {
  let response; let firstTokenTimer = null; let upstreamController = null;
  if (provider === "cloudflare") {
    if (!AI || typeof AI.run !== "function") return null;
    const resolved = resolverModeloCloudflare(model);
    const input = { messages: [...(system ? [{ role: "system", content: String(system).slice(0, 24000) }] : []), ...messages], max_tokens: Math.max(128, Math.min(Number(maxOutputTokens) || 1800, 6000)), temperature: 0.2, stream: true };
    const output = await AI.run(resolved.id, input);
    const stream = output?.getReader ? output : output?.body;
    if (!stream?.getReader) return null;
    response = { ok: true, body: stream };
  } else {
    const request = buildRequest(provider, model, key, env, messages, system, maxOutputTokens); if (!request) return null;
    upstreamController = new AbortController();
    firstTokenTimer = setTimeout(() => upstreamController.abort(), 12000);
    try { response = await fetch(request.url, { method: "POST", headers: request.headers, body: JSON.stringify(request.body), signal: upstreamController.signal }); }
    catch (error) { if (firstTokenTimer) clearTimeout(firstTokenTimer); throw error; }
  }
  if (!response.ok || !response.body?.getReader) { if (firstTokenTimer) clearTimeout(firstTokenTimer); return null; }
  const reader = response.body.getReader(); const decoder = new TextDecoder(); let buffer = ""; let usage = null; let finished = false;
  if (provider === "cloudflare") firstTokenTimer = setTimeout(() => { try { reader.cancel(); } catch {} }, 12000);
  const next = async () => {
    while (true) {
      const boundary = buffer.search(/\r?\n\r?\n/);
      if (boundary >= 0) {
        const frame = buffer.slice(0, boundary); const separator = buffer.slice(boundary).match(/^\r?\n\r?\n/)[0]; buffer = buffer.slice(boundary + separator.length);
        const parsed = parseProviderSseFrame(frame, provider); if (parsed.usage) usage = parsed.usage;
        if (parsed.done) { finished = true; return { done: true, text: "", usage }; }
        if (parsed.text) return { done: false, text: parsed.text, usage }; continue;
      }
      if (finished) return { done: true, text: "", usage };
      const item = await reader.read();
      if (item.done) {
        buffer += decoder.decode();
        if (buffer.trim()) { const parsed = parseProviderSseFrame(buffer, provider); buffer = ""; if (parsed.usage) usage = parsed.usage; if (parsed.text) return { done: false, text: parsed.text, usage }; }
        finished = true; return { done: true, text: "", usage };
      }
      buffer += decoder.decode(item.value, { stream: true });
    }
  };
  let first;
  try { first = await next(); }
  catch (error) { if (firstTokenTimer) clearTimeout(firstTokenTimer); try { await reader.cancel(); } catch {} throw error; }
  if (firstTokenTimer) clearTimeout(firstTokenTimer);
  if (first.done || !first.text) { try { await reader.cancel(); } catch {} return null; }
  return { reader, next, first, get usage() { return usage; }, cancel: () => reader.cancel() };
}
export function createAlfredSseResponse(stream, { provider, model, route, onComplete, onError } = {}) {
  const encoder = new TextEncoder();
  const headers = { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" };
  return new Response(new ReadableStream({
    async start(controller) {
      const send = value => controller.enqueue(encoder.encode("data: " + JSON.stringify(value) + "\n\n"));
      let text = ""; let usage = stream.usage || null;
      try {
        send({ type: "meta", model, provider, route });
        let item = stream.first;
        while (item && !item.done) { text += item.text; send({ type: "delta", text: item.text }); item = await stream.next(); if (item.usage) usage = item.usage; }
        const result = await onComplete?.({ text, usage });
        send({ type: "done", text: result?.text ?? text, tokens: result?.tokens ?? (usage?.totalTokens || null), neurons: result?.neurons, provider, model: result?.model || model, usage: result?.usage || usage, rateLimits: result?.rateLimits || null, finishReason: result?.finishReason || usage?.finishReason || null, audit: result?.audit || { intelligenceRoute: route }, execution: result?.execution || { provider, model, authoritative: true }, toolCalls: result?.toolCalls || [] });
      } catch (error) {
        try { await onError?.({ error, text, usage }); } catch {}
        send({ type: "error", message: String(error?.message || "A conexão de geração foi interrompida.").slice(0, 500) });
      } finally { try { controller.close(); } catch {} }
    },
    cancel() { try { stream.cancel?.(); } catch {} },
  }), { headers });
}
