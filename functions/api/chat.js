import { json, getUser, rateLimit } from "../_auth.js";
/**
 * Alfred — Worker Backend (Cloudflare Pages Functions)
 * Arquivo: functions/api/chat.js
 *
 * Rota: POST /api/chat
 * Responsabilidade: proxy seguro para todas as LLMs,
 * roteamento automático por task type, controle de limites via KV.
 */

export function erroDoProvedor(provider, model, status, data) {
  const detail = data?.error?.message || data?.message || data?.error?.status_msg ||
    data?.base_resp?.status_msg || data?.error || "O provedor recusou a solicitação sem informar detalhes.";
  const code = data?.error?.status || data?.error?.code || data?.code || data?.base_resp?.status_code || null;
  const error = new Error(`${provider} HTTP ${status} (${model}): ${String(detail).slice(0, 700)}`);
  error.upstreamStatus = status;
  error.upstreamCode = code == null ? null : String(code).slice(0, 120);
  error.provider = provider;
  error.model = model;
  return error;
}

export function limiteTokensDeSaida(messages, provider) {
  const history = Array.isArray(messages) ? messages : [];
  const lastUser = [...history].reverse().find(message => message?.role === "user")?.content || "";
  const totalChars = history.reduce((sum, message) => sum + String(message?.content || "").length, 0);
  const pedidoDeCompilacao = /organize|organizar|compile|compilar|re[uú]na|reunir|consolide|consolidar|transcreva|transcrever|reproduza|sem perder nada|na [ií]ntegra|todas as perguntas|todas as respostas|bloco [uú]nico/i.test(lastUser);
  if (!pedidoDeCompilacao) return provider === "openrouter" || provider === "minimax" ? 1500 : 1800;
  // Respostas extensas recebem orçamento proporcional ao material de origem, com teto previsível.
  return Math.min(6000, Math.max(3000, Math.ceil(totalChars / 3)));
}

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
    antigravity: env.GEMINI_API_KEY,
    groq: env.GROQ_API_KEY,
    openrouter: env.OPENROUTER_API_KEY,
    minimax: env.MINIMAX_API_KEY,
    cohere: env.COHERE_API_KEY,
  };

  if (!Object.prototype.hasOwnProperty.call(KEYS, provider)) return json({ error: "Provedor desconhecido." }, 400);
  if (!KEYS[provider]) return json({ error: `A chave do provedor ${provider} não foi configurada no Cloudflare.` }, 503);
  if (!Array.isArray(messages) || messages.length > 100 || messages.some(m => !m || !["user", "assistant"].includes(m.role) || typeof m.content !== "string" || m.content.length > 30000)) return json({ error: "Histórico de mensagens inválido." }, 400);

  // Calcula o orçamento antes de chamar qualquer provedor. Sem esta variável,
  // as chamadas falham com ReferenceError e o frontend percorre todos os fallbacks.
  const outputLimit = limiteTokensDeSaida(messages, provider);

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
    antigravity: 120_000,   // orçamento local; o limite real é controlado pelo Gemini API
    groq:       130_000,    // tokens/dia estimado free
    openrouter: 180_000,
    minimax:    900_000,
    cohere:     100_000, // limite local estimado de tokens; a cota de chamadas é controlada pelo trial da Cohere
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
      result = await callGemini(KEYS.gemini, model, messages, systemPrompt, outputLimit);
    } else if (provider === "antigravity") {
      result = await callAntigravity(KEYS.antigravity, model, messages, systemPrompt, outputLimit);
    } else if (provider === "groq") {
      result = await callGroq(KEYS.groq, model, messages, systemPrompt, outputLimit);
    } else if (provider === "openrouter") {
      result = await callOpenRouter(KEYS.openrouter, model, messages, systemPrompt, outputLimit);
    } else if (provider === "minimax") {
      result = await callMiniMax(KEYS.minimax, model, messages, systemPrompt, outputLimit);
    } else if (provider === "cohere") {
      result = await callCohere(KEYS.cohere, model, messages, systemPrompt, outputLimit);
    } else {
      return new Response(JSON.stringify({ error: "Provedor desconhecido" }), { status: 400, headers });
    }
  } catch (err) {
    return new Response(JSON.stringify({
      error: err.message,
      provider: err.provider || provider,
      model: err.model || model,
      upstreamStatus: err.upstreamStatus || null,
      upstreamCode: err.upstreamCode || null,
    }), { status: 502, headers });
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

// Antigravity Managed Agent — API oficial Interactions do Google AI Studio.
// A chave GEMINI_API_KEY autentica o endpoint; o agente roda no sandbox remoto do Google.
export function formatarHistoricoAntigravity(messages, system) {
  const history = (Array.isArray(messages) ? messages : []).slice(-40).map(message => {
    const role = message?.role === "assistant" ? "ALFRED" : "USUÁRIO";
    const content = String(message?.content || "").slice(-12000);
    return `[${role}]\n${content}`;
  }).join("\\n\\n").slice(-56000);
  return [
    "INSTRUÇÕES DO ALFRED (preserve esta persona e responda em português brasileiro, salvo pedido em outro idioma):",
    String(system || "Você é Alfred, assistente pessoal útil, rigoroso e cordial.").slice(0, 14000),
    "HISTÓRICO DA CONVERSA:", history,
    "Responda à última mensagem do usuário. Use ferramentas de pesquisa, navegação ou execução apenas quando forem pertinentes à tarefa. Não afirme que executou algo que não executou."
  ].join("\\n\\n");
}

export function extrairTextoAntigravity(data) {
  if (typeof data?.output_text === "string" && data.output_text.trim()) return data.output_text.trim();
  const outputs = Array.isArray(data?.outputs) ? data.outputs : [];
  const text = outputs.map(item => item?.text || item?.content?.map?.(part => part?.text || "").join("") || "").filter(Boolean).join("\\n\\n");
  return text.trim();
}

async function callAntigravity(key, model, messages, system, maxOutputTokens = 1800) {
  const token = String(key || "").trim();
  if (!token) throw new Error("GEMINI_API_KEY não está configurada para o Antigravity.");
  const input = formatarHistoricoAntigravity(messages, system);
  const totalBudget = maxOutputTokens >= 3000 ? 24000 : 16000;
  const r = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
    method: "POST",
    signal: AbortSignal.timeout(180000),
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": token,
      "Api-Revision": "2026-05-20",
    },
    body: JSON.stringify({
      agent: "antigravity-preview-09-2026",
      input,
      environment: "remote",
      agent_config: {
        type: "antigravity",
        model: model || "gemini-4-hydrogen",
        max_total_tokens: totalBudget,
      },
    }),
  });
  let data = {};
  try { data = await r.json(); } catch {}
  if (!r.ok) throw erroDoProvedor("Antigravity", model, r.status, data);
  const text = extrairTextoAntigravity(data);
  if (!text) throw new Error(`Antigravity terminou sem texto utilizável (status: ${data.status || "desconhecido"}).`);
  return { text, tokens: Number(data.usage?.total_tokens || data.usage?.totalTokens || 0) || Math.ceil((input.length + text.length) / 4) };
}

async function callGemini(key, model, messages, system, maxOutputTokens = 1800) {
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
      generationConfig: { maxOutputTokens, temperature: 0.2 },
      safetySettings: [
        { category: "HARM_CATEGORY_HARASSMENT",    threshold: "BLOCK_ONLY_HIGH" },
        { category: "HARM_CATEGORY_HATE_SPEECH",   threshold: "BLOCK_ONLY_HIGH" },
        { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_ONLY_HIGH" },
      ],
    }),
  });

  const data = await r.json();
  if (!r.ok) throw erroDoProvedor("Gemini", model, r.status, data);

  return {
    text:   data.candidates?.[0]?.content?.parts?.[0]?.text || "(sem resposta)",
    tokens: data.usageMetadata?.totalTokenCount || 200,
  };
}

async function callGroq(key, model, messages, system, maxOutputTokens = 1800) {
  const msgs = [];
  if (system) msgs.push({ role: "system", content: system });
  msgs.push(...messages);

  const r = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    signal: AbortSignal.timeout(45000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages: msgs, max_tokens: maxOutputTokens, temperature: 0.2 }),
  });

  const data = await r.json();
  if (!r.ok) throw erroDoProvedor("Groq", model, r.status, data);

  return {
    text:   data.choices?.[0]?.message?.content || "(sem resposta)",
    tokens: data.usage?.total_tokens || 200,
  };
}

async function callOpenRouter(key, model, messages, system, maxOutputTokens = 1500) {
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
    body: JSON.stringify({ model, messages: msgs, max_tokens: maxOutputTokens, temperature: 0.2 }),
  });

  const data = await r.json();
  if (!r.ok) throw erroDoProvedor("OpenRouter", model, r.status, data);

  return {
    text:   data.choices?.[0]?.message?.content || "(sem resposta)",
    tokens: data.usage?.total_tokens || 150,
  };
}

async function callCohere(key, model, messages, system, maxOutputTokens = 1800) {
  const msgs = [];
  if (system) msgs.push({ role: "system", content: system });
  msgs.push(...messages);

  const r = await fetch("https://api.cohere.com/v2/chat", {
    method: "POST",
    signal: AbortSignal.timeout(45000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages: msgs, max_tokens: maxOutputTokens, temperature: 0.2 }),
  });

  const data = await r.json();
  if (!r.ok) throw erroDoProvedor("Cohere", model, r.status, data);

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

async function callMiniMax(key, model, messages, system, maxOutputTokens = 1500) {
  const msgs = [];
  if (system) msgs.push({ role: "system", name: "alfred_sys", content: system });
  messages.forEach(m => msgs.push({ ...m, name: m.role === "assistant" ? "alfred" : "user" }));

  const r = await fetch("https://api.minimax.io/v1/text/chatcompletion_v2", {
    method: "POST",
    signal: AbortSignal.timeout(45000),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, messages: msgs, max_tokens: maxOutputTokens, temperature: 0.2 }),
  });

  const data = await r.json();
  if (!r.ok) throw erroDoProvedor("MiniMax", model, r.status, data);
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
