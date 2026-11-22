import { json, getUser, rateLimit } from "../_auth.js";
/**
 * Alfred — Worker Backend (Cloudflare Pages Functions)
 * Arquivo: functions/api/chat.js
 *
 * Rota: POST /api/chat
 * Responsabilidade: proxy seguro para todas as LLMs,
 * roteamento automático por task type, controle de limites via KV.
 */

export async function onRequestPost(context) {
  const { request, env } = context;
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, `chat:${user.id}`, 30, 60);
  if (!rate.ok) return json({ error: "Você atingiu o limite de 30 mensagens por minuto. Aguarde um pouco." }, 429);
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };

  // Lê o body
  let body;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: "Body inválido" }), { status: 400, headers });
  }

  const { messages, provider, model, systemPrompt } = body;

  if (!messages || !provider || !model) {
    return new Response(JSON.stringify({ error: "Parâmetros ausentes" }), { status: 400, headers });
  }

  // Chaves das APIs via variáveis de ambiente do Cloudflare
  const KEYS = {
    gemini: env.GEMINI_API_KEY,
    groq: env.GROQ_API_KEY,
    openrouter: env.OPENROUTER_API_KEY,
    minimax: env.MINIMAX_API_KEY,
    cohere: env.COHERE_API_KEY,
    deepseek: env.DEEPSEEK_API_KEY,
    openai: env.OPENAI_API_KEY,
  };

  if (!Object.prototype.hasOwnProperty.call(KEYS, provider)) return json({ error: "Provedor desconhecido." }, 400);
  if (!KEYS[provider]) return json({ error: `A chave do provedor ${provider} não foi configurada no Cloudflare.` }, 503);
  if (!Array.isArray(messages) || messages.length > 100 || messages.some(m => !m || !["user", "assistant"].includes(m.role) || typeof m.content !== "string" || m.content.length > 30000)) return json({ error: "Histórico de mensagens inválido." }, 400);

  // Controle de uso via KV (se configurado)
  const today = new Date().toISOString().slice(0, 10);
  const usageKey = `usage:${provider}:${today}`;
  let currentUsage = 0;

  if (env.ALFRED_KV) {
    try {
      const stored = await env.ALFRED_KV.get(usageKey);
      currentUsage = stored ? parseInt(stored, 10) : 0;
    } catch {}
  }

  // Limites diários por provider (tokens estimados)
  const DAILY_LIMITS = {
    gemini:     1_400_000,  // Flash free tier
    groq:       130_000,    // tokens/dia estimado free
    openrouter: 180_000,
    minimax:    900_000,
    cohere:     100_000, // limite local estimado de tokens; a cota de chamadas é controlada pelo trial da Cohere
    deepseek:   500_000, // limite local estimado; o faturamento real é controlado pela DeepSeek
    openai:     500_000, // limite local estimado; o faturamento real é controlado pela OpenAI
  };

  if (currentUsage >= (DAILY_LIMITS[provider] || 100_000)) {
    return new Response(JSON.stringify({
      error: "limite_diario",
      message: `Limite diário do ${provider} atingido. Tente outro provedor.`,
    }), { status: 429, headers });
  }

  // ── Chamadas às APIs ──
  let result;

  try {
    if (provider === "gemini") {
      result = await callGemini(KEYS.gemini, model, messages, systemPrompt);
    } else if (provider === "groq") {
      result = await callGroq(KEYS.groq, model, messages, systemPrompt);
    } else if (provider === "openrouter") {
      result = await callOpenRouter(KEYS.openrouter, model, messages, systemPrompt);
    } else if (provider === "minimax") {
      result = await callMiniMax(KEYS.minimax, model, messages, systemPrompt);
    } else if (provider === "cohere") {
      result = await callCohere(KEYS.cohere, model, messages, systemPrompt);
    } else if (provider === "deepseek") {
      result = await callDeepSeek(KEYS.deepseek, model, messages, systemPrompt);
    } else if (provider === "openai") {
      result = await callOpenAI(KEYS.openai, model, messages, systemPrompt);
    } else {
      return new Response(JSON.stringify({ error: "Provedor desconhecido" }), { status: 400, headers });
    }
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 502, headers });
  }

  // Salva uso estimado no KV
  if (env.ALFRED_KV && result.tokens) {
    try {
      await env.ALFRED_KV.put(usageKey, String(currentUsage + result.tokens), {
        expirationTtl: 60 * 60 * 25, // expira em 25h
      });
    } catch {}
  }

  return new Response(JSON.stringify({
    text:     result.text,
    tokens:   result.tokens,
    provider,
    model,
  }), { headers });
}

export async function onRequestOptions() { return new Response(null, { status: 204 }); }

// ── Implementações das APIs ──

async function callGemini(key, model, messages, system) {
  // Instruções de sistema nativas: não simular uma conversa usuário/modelo.
  const history = messages.map(m => ({
    role: m.role === "assistant" ? "model" : "user",
    parts: [{ text: m.content }],
  }));

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`;
  const r = await fetch(url, {
    method: "POST",
    signal: AbortSignal.timeout(45000),
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: history,
      systemInstruction: system ? { parts: [{ text: system }] } : undefined,
      generationConfig: { maxOutputTokens: 1800, temperature: 0.2 },
      safetySettings: [
        { category: "HARM_CATEGORY_HARASSMENT",    threshold: "BLOCK_ONLY_HIGH" },
        { category: "HARM_CATEGORY_HATE_SPEECH",   threshold: "BLOCK_ONLY_HIGH" },
        { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_ONLY_HIGH" },
      ],
    }),
  });

  const data = await r.json();
  if (!r.ok) throw new Error(data.error?.message || `Gemini ${r.status}`);

  return {
    text:   data.candidates?.[0]?.content?.parts?.[0]?.text || "(sem resposta)",
    tokens: data.usageMetadata?.totalTokenCount || 200,
  };
}

async function callGroq(key, model, messages, system) {
  const msgs = [];
  if (system) msgs.push({ role: "system", content: system });
  msgs.push(...messages);

  const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    signal: AbortSignal.timeout(45000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages: msgs, max_tokens: 1800, temperature: 0.2 }),
  });

  const data = await r.json();
  if (!r.ok) throw new Error(data.error?.message || `Groq ${r.status}`);

  return {
    text:   data.choices?.[0]?.message?.content || "(sem resposta)",
    tokens: data.usage?.total_tokens || 200,
  };
}

async function callOpenRouter(key, model, messages, system) {
  const msgs = [];
  if (system) msgs.push({ role: "system", content: system });
  msgs.push(...messages);

  const token = String(key || "").trim().replace(/^Bearer\s+/i, "");
  if (!token) throw new Error("OPENROUTER_API_KEY está vazia no ambiente do Cloudflare.");
  const r = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    signal: AbortSignal.timeout(45000),
    headers: {
      "Content-Type": "application/json",
      Authorization:  `Bearer ${token}`,
      "HTTP-Referer": "https://www.kimpierre.com.br/alfred",
      "X-Title":      "Alfred Butler",
    },
    body: JSON.stringify({ model, messages: msgs, max_tokens: 1500, temperature: 0.2 }),
  });

  const data = await r.json();
  if (!r.ok) throw new Error(data.error?.message || `OpenRouter ${r.status}`);

  return {
    text:   data.choices?.[0]?.message?.content || "(sem resposta)",
    tokens: data.usage?.total_tokens || 150,
  };
}

async function callOpenAI(key, model, messages, system) {
  const input = messages.map(message => ({
    role: message.role,
    content: [{ type: "input_text", text: message.content }],
  }));
  const r = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    signal: AbortSignal.timeout(45000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      instructions: system || "",
      input,
      max_output_tokens: 3000,
    }),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error?.message || `OpenAI HTTP ${r.status}`);
  const text = data.output_text || (data.output || [])
    .flatMap(item => item.content || [])
    .filter(part => part.type === "output_text")
    .map(part => part.text || "")
    .join("");
  if (typeof text !== "string" || !text.trim()) throw new Error("OpenAI retornou uma resposta vazia.");
  return { text, tokens: data.usage?.total_tokens || ((data.usage?.input_tokens || 0) + (data.usage?.output_tokens || 0)) || 200 };
}

async function callDeepSeek(key, model, messages, system) {
  const msgs = [];
  if (system) msgs.push({ role: "system", content: system });
  msgs.push(...messages);
  const r = await fetch("https://api.deepseek.com/chat/completions", {
    method: "POST",
    signal: AbortSignal.timeout(45000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      messages: msgs,
      max_tokens: 3000,
      temperature: 0.2,
      thinking: { type: "disabled" },
    }),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error?.message || `DeepSeek HTTP ${r.status}`);
  const text = data.choices?.[0]?.message?.content;
  if (typeof text !== "string" || !text.trim()) throw new Error("DeepSeek retornou uma resposta vazia.");
  return { text, tokens: data.usage?.total_tokens || 200 };
}

async function callCohere(key, model, messages, system) {
  const msgs = [];
  if (system) msgs.push({ role: "system", content: system });
  msgs.push(...messages);

  const r = await fetch("https://api.cohere.com/v2/chat", {
    method: "POST",
    signal: AbortSignal.timeout(45000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages: msgs, max_tokens: 1800, temperature: 0.2 }),
  });

  const data = await r.json();
  if (!r.ok) throw new Error(data.message || data.error?.message || `Cohere HTTP ${r.status}`);

  const content = data.message?.content;
  const text = Array.isArray(content)
    ? content.map(part => typeof part === "string" ? part : part?.text || "").join("")
    : "";
  if (!text.trim()) throw new Error("Cohere retornou uma resposta vazia.");

  const usage = data.usage?.tokens || data.usage || {};
  return {
    text,
    tokens: Number(usage.input_tokens || 0) + Number(usage.output_tokens || 0) || 200,
  };
}

async function callMiniMax(key, model, messages, system) {
  const msgs = [];
  if (system) msgs.push({ role: "system", name: "alfred_sys", content: system });
  messages.forEach(m => msgs.push({ ...m, name: m.role === "assistant" ? "alfred" : "user" }));

  const r = await fetch("https://api.minimax.io/v1/text/chatcompletion_v2", {
    method: "POST",
    signal: AbortSignal.timeout(45000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages: msgs, max_tokens: 1500, temperature: 0.2 }),
  });

  const data = await r.json();
  if (!r.ok) throw new Error(data.base_resp?.status_msg || data.error?.message || `MiniMax HTTP ${r.status}`);
  if (data.base_resp && Number(data.base_resp.status_code) !== 0) {
    throw new Error(`MiniMax ${data.base_resp.status_code}: ${data.base_resp.status_msg || "erro informado pelo provedor"}`);
  }

  const content = data.choices?.[0]?.message?.content;
  const text = Array.isArray(content)
    ? content.map(part => typeof part === "string" ? part : part?.text || "").join("")
    : content;
  if (typeof text !== "string" || !text.trim()) {
    throw new Error("MiniMax retornou resposta vazia. Verifique status_code, saldo e filtros de conteúdo da API.");
  }

  return {
    text,
    tokens: data.usage?.total_tokens || 150,
  };
}
