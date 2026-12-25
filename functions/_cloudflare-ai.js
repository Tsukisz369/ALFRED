import { resumirResultadoFerramenta } from "./_tool-audit.js";

export const CLOUDFLARE_AI_MODELS = Object.freeze({
  "cloudflare-glm47": {
    id: "@cf/zai-org/glm-4.7-flash",
    label: "GLM-4.7 Flash",
    freeTier: true,
    toolCalling: true,
  },
  "cloudflare-gemma4": {
    id: "@cf/google/gemma-4-26b-a4b-it",
    label: "Gemma 4 26B",
    freeTier: true,
    toolCalling: true,
  },
  "cloudflare-gptoss20b": {
    id: "@cf/openai/gpt-oss-20b",
    label: "GPT-OSS 20B",
    freeTier: true,
    toolCalling: true,
  },
  "cloudflare-granite4": {
    id: "@cf/ibm-granite/granite-4.0-h-micro",
    label: "Granite 4.0 H-Micro",
    freeTier: true,
    toolCalling: true,
  },
  "cloudflare-phonellm": {
    id: "@cf/daily-co/phonellm-mini-alpha-2",
    label: "PhoneLLM Mini",
    freeTier: true,
    toolCalling: true,
  },
});

const MODELS_BY_ID = new Map(Object.entries(CLOUDFLARE_AI_MODELS).map(([key, value]) => [value.id, { key, ...value }]));

export const CLOUDFLARE_AI_DAILY_BUDGET_NEURONS = 8000;
export const CLOUDFLARE_MAX_TOOL_ROUNDS = 8;
export const CLOUDFLARE_MAX_TOOL_CALLS_PER_TURN = 12;
const NEURONS_PER_MILLION = Object.freeze({
  "@cf/zai-org/glm-4.7-flash": { input: 5500, output: 36400 },
  "@cf/google/gemma-4-26b-a4b-it": { input: 9091, output: 27273 },
  "@cf/openai/gpt-oss-20b": { input: 18182, output: 27273 },
  "@cf/ibm-granite/granite-4.0-h-micro": { input: 1545, output: 10182 },
  "@cf/daily-co/phonellm-mini-alpha-2": { input: 5455, output: 21818 },
});

const FALLBACK_KEYS = Object.freeze({
  "cloudflare-glm47": ["cloudflare-gemma4", "cloudflare-granite4"],
  "cloudflare-gemma4": ["cloudflare-granite4"],
  "cloudflare-gptoss20b": ["cloudflare-gemma4", "cloudflare-granite4"],
  "cloudflare-granite4": ["cloudflare-gemma4"],
  "cloudflare-phonellm": ["cloudflare-granite4", "cloudflare-gemma4"],
});

export function estimarNeuronasCloudflare(model, messages, system = "", maxOutputTokens = 1800) {
  const selected = resolverModeloCloudflare(model);
  // Cada inferência (inclusive fallback e etapa de ferramenta) recebe sua própria reserva D1.
  const rates = NEURONS_PER_MILLION[selected.id];
  const chars = (Array.isArray(messages) ? messages : []).reduce((sum, message) => sum + String(message?.content || "").length, 0) + String(system || "").length;
  const inputTokens = Math.max(1, Math.ceil(chars / 2));
  const outputTokens = Math.max(128, Math.min(Number(maxOutputTokens) || 1800, 6000));
  // Reserva conservadora: 35% de margem para tokenizer, raciocínio interno e variações do modelo.
  return Math.max(1, Math.ceil(((inputTokens * rates.input) + (outputTokens * rates.output)) / 1_000_000 * 1.35));
}

export async function reservarCotaCloudflare(db, model, messages, system = "", maxOutputTokens = 1800, now = Date.now()) {
  if (!db) return { ok: false, status: 503, error: "D1 indisponível: a rota gratuita foi interrompida para evitar consumo sem controle de orçamento." };
  const selected = resolverModeloCloudflare(model);
  const reserveNeurons = estimarNeuronasCloudflare(selected.id, messages, system, maxOutputTokens);
  const dayStart = Math.floor(now / 86400000) * 86400;
  const nowIso = new Date(now).toISOString();
  try {
    const row = await db.prepare(`
      INSERT INTO alfred_groq_usage_windows
        (model_id, window_type, window_start, requests, tokens, updated_at)
      VALUES ('cloudflare-workers-ai-free', 'day', ?, 1, ?, ?)
      ON CONFLICT(model_id, window_type, window_start) DO UPDATE SET
        requests = alfred_groq_usage_windows.requests + 1,
        tokens = alfred_groq_usage_windows.tokens + excluded.tokens,
        updated_at = excluded.updated_at
      WHERE alfred_groq_usage_windows.tokens + excluded.tokens <= ?
      RETURNING requests, tokens
    `).bind(dayStart, reserveNeurons, nowIso, CLOUDFLARE_AI_DAILY_BUDGET_NEURONS).first();
    if (!row) return { ok: false, status: 429, error: "O orçamento diário gratuito do Alfred para Cloudflare Workers AI foi atingido (8.000 de 10.000 Neurons reservados). Aguarde a renovação diária; nenhum provedor pago será acionado." };
    return { ok: true, model: selected.id, dayStart, reserveNeurons, budgetNeurons: CLOUDFLARE_AI_DAILY_BUDGET_NEURONS };
  } catch (error) {
    const message = String(error?.message || error || "");
    // Se apenas a franquia diária de gravações do D1 acabou, a própria
    // plataforma Cloudflare continua impondo o teto Free de Workers AI.
    // Não bloquear o modelo por um contador auxiliar que já não pode gravar.
    if (/D1_ERROR/i.test(message) && /daily row write limit/i.test(message)) {
      console.warn("Contador auxiliar de Workers AI indisponível por limite de gravações D1; usando o teto nativo do plano Cloudflare Free.");
      return {
        ok: true,
        tracked: false,
        degraded: true,
        reason: "D1 daily row write limit exceeded; provider-side Free quota remains authoritative.",
        model: selected.id,
        dayStart,
        reserveNeurons,
        budgetNeurons: CLOUDFLARE_AI_DAILY_BUDGET_NEURONS,
      };
    }
    const failure = new Error("Não foi possível reservar o orçamento gratuito de Workers AI no D1. A chamada foi interrompida para evitar cobrança sem controle.");
    failure.cause = error;
    throw failure;
  }
}

export async function reconciliarCotaCloudflare(db, reservation, actualNeurons = 0) {
  if (!reservation?.ok || !db || reservation.tracked === false) return;
  const actual = Math.max(0, Math.ceil(Number(actualNeurons) || 0));
  const delta = actual - reservation.reserveNeurons;
  if (!delta) return;
  await db.prepare(`
    UPDATE alfred_groq_usage_windows
    SET tokens = MAX(0, tokens + ?), updated_at = ?
    WHERE model_id = 'cloudflare-workers-ai-free' AND window_type = 'day' AND window_start = ?
  `).bind(delta, new Date().toISOString(), reservation.dayStart).run();
}

export function resolverModeloCloudflare(model) {
  const alias = typeof model === "string" ? model : "";
  const found = CLOUDFLARE_AI_MODELS[alias]
    ? { key: alias, ...CLOUDFLARE_AI_MODELS[alias] }
    : MODELS_BY_ID.get(model);
  if (!found || found.freeTier !== true || !found.key) {
    throw new Error("Modelo Workers AI não autorizado na rota gratuita do Alfred.");
  }
  return found;
}

export function normalizarRespostaCloudflare(data) {
  const payload = data?.result || data || {};
  const choice = payload?.choices?.[0] || null;
  const message = choice?.message || {};
  const rawText = typeof message.content === "string"
    ? message.content
    : Array.isArray(message.content)
      ? message.content.map(part => typeof part === "string" ? part : part?.text || "").join("")
      : typeof payload?.response === "string" ? payload.response : "";
  const rawCalls = Array.isArray(message.tool_calls) ? message.tool_calls
    : Array.isArray(payload.tool_calls) ? payload.tool_calls : [];
  const toolCalls = rawCalls.map((call, index) => {
    if (call?.function?.name) return {
      id: String(call.id || `cloudflare-tool-${index + 1}`),
      type: "function",
      function: {
        name: String(call.function.name),
        arguments: call.function.arguments ?? "{}",
      },
    };
    return {
      id: String(call?.id || `cloudflare-tool-${index + 1}`),
      type: "function",
      function: {
        name: String(call?.name || ""),
        arguments: call?.arguments ?? "{}",
      },
    };
  }).filter(call => call.function.name);
  const usage = payload?.usage || {};
  const promptTokens = Number(usage.prompt_tokens || 0);
  const totalReported = Number(usage.total_tokens || usage.totalTokens || 0);
  const completionTokens = Number(usage.completion_tokens || (totalReported > promptTokens ? totalReported - promptTokens : 0));
  const text = rawText.trim();
  return {
    text,
    finishReason: choice?.finish_reason || payload?.finish_reason || null,
    tokens: totalReported || (promptTokens + completionTokens) || Math.max(1, Math.ceil(text.length / 4)),
    tokensSource: totalReported > 0 || promptTokens + completionTokens > 0 ? "provider_usage" : "estimated_text",
    toolCalls,
    neurons: Number(usage.neurons || usage.total_neurons || 0),
    promptTokens,
    completionTokens,
  };
}

export function normalizarMensagemCloudflare(message) {
  const role = ["system", "user", "assistant", "tool"].includes(message?.role) ? message.role : "user";
  const raw = message?.content;
  const extractText = value => {
    if (typeof value === "string") return value;
    if (Array.isArray(value)) return value.map(extractText).filter(Boolean).join("\n");
    if (value && typeof value === "object") {
      if (typeof value.text === "string") return value.text;
      if (typeof value.content === "string") return value.content;
    }
    return "";
  };
  // Workers AI schemas for chat models require content:string. In particular,
  // assistant tool-call messages may return content:null and some models return
  // text parts as arrays; neither representation can be sent back verbatim.
  const content = raw == null ? "" : extractText(raw);
  const normalized = { role, content: String(content).slice(0, 30000) };
  if (role === "assistant" && Array.isArray(message?.tool_calls)) normalized.tool_calls = message.tool_calls;
  if (role === "tool") {
    if (message?.tool_call_id != null) normalized.tool_call_id = String(message.tool_call_id).slice(0, 200);
    if (message?.name != null) normalized.name = String(message.name).slice(0, 128);
  }
  return normalized;
}

export async function callCloudflareWorkersAI({
  AI,
  model,
  messages,
  system,
  maxOutputTokens = 1800,
  userId,
  toolContext = null,
  executeTool,
  tools: toolDefinitions = [],
  reserveAdditional,
}) {
  if (!AI || typeof AI.run !== "function") {
    const error = new Error("Workers AI não está vinculado ao ambiente Cloudflare deste deployment.");
    error.upstreamStatus = 503;
    error.provider = "Cloudflare Workers AI";
    error.model = model;
    throw error;
  }

  let selected = resolverModeloCloudflare(model);
  const history = [];
  if (system) history.push({ role: "system", content: String(system).slice(0, 24000) });
  history.push(...(Array.isArray(messages) ? messages : []).map(message => ({
    role: message.role,
    content: String(message.content || "").slice(0, 30000),
  })));

  const toolCalls = [];
  let useTools = Boolean(toolContext && selected.toolCalling && typeof executeTool === "function");
  let tools = useTools ? toolDefinitions : undefined;
  let totalTokens = 0;
  let totalNeurons = 0;
  let tokensSource = "provider_usage";
  let lastFinishReason = null;
  let inferenceCount = 0;

  try {
    for (let round = 0; round <= (useTools ? CLOUDFLARE_MAX_TOOL_ROUNDS : 0); round++) {
      const input = {
        messages: history.map(normalizarMensagemCloudflare),
        max_tokens: Math.max(128, Math.min(Number(maxOutputTokens) || 1800, 6000)),
        temperature: 0.2,
        ...(useTools && round < CLOUDFLARE_MAX_TOOL_ROUNDS ? {
          tools,
          ...(toolContext?.forceContext7 && round === 0 ? {
            tool_choice: { type: "function", function: { name: "context7_resolve_library" } },
          } : {}),
          ...(toolContext?.forceContext7 && round === 1 ? {
            tool_choice: { type: "function", function: { name: "context7_query_docs" } },
          } : {}),
        } : {}),
      };
      const addUsage = normalized => {
        totalTokens += normalized.tokens;
        if (normalized.tokensSource !== "provider_usage") tokensSource = "estimated_or_mixed";
        const rates = NEURONS_PER_MILLION[selected.id];
        const promptTokens = normalized.promptTokens;
        const completionTokens = normalized.completionTokens;
        const estimatedNeurons = promptTokens || completionTokens
          ? ((promptTokens * rates.input) + (completionTokens * rates.output)) / 1_000_000
          : (normalized.tokens * rates.output) / 1_000_000;
        totalNeurons += normalized.neurons || estimatedNeurons;
      };
      const fallbackQueue = FALLBACK_KEYS[selected.key] || [];
      let fallbackIndex = 0;
      const isCapacityFailure = cause => {
        const status = Number(cause?.status || cause?.statusCode || 0);
        const code = String(cause?.code || cause?.error?.code || "");
        return status === 503 || status === 529 || code === "3040"
          || /capacity|overloaded|temporarily unavailable|model unavailable|out of capacity/i.test(String(cause?.message || ""));
      };
      const runWithFallback = async () => {
        while (true) {
          try {
            if (inferenceCount > 0 && typeof reserveAdditional === "function") {
              await reserveAdditional({
                model: selected.id,
                messages: history,
                maxOutputTokens,
              });
            }
            inferenceCount += 1;
            return await AI.run(selected.id, input);
          } catch (cause) {
            if (!isCapacityFailure(cause) || fallbackIndex >= fallbackQueue.length) throw cause;
            selected = resolverModeloCloudflare(fallbackQueue[fallbackIndex++]);
          }
        }
      };
      let result = await runWithFallback();
      let normalized = normalizarRespostaCloudflare(result);
      addUsage(normalized);
      // Alguns modelos de raciocínio podem esgotar a saída com pensamento interno.
      // Avança pela cadeia gratuita configurada sem recorrer a provedores externos.
      while (!normalized.text && !normalized.toolCalls.length && fallbackIndex < fallbackQueue.length) {
        selected = resolverModeloCloudflare(fallbackQueue[fallbackIndex++]);
        result = await runWithFallback();
        normalized = normalizarRespostaCloudflare(result);
        addUsage(normalized);
      }
      const choice = result?.choices?.[0] || result?.result?.choices?.[0] || {};
      lastFinishReason = normalized.finishReason || lastFinishReason;

      if (!normalized.toolCalls.length) {
        if (!normalized.text) throw new Error("Cloudflare Workers AI retornou uma resposta vazia.");
        return {
          text: normalized.text,
          model: selected.id,
          finishReason: lastFinishReason,
          tokens: totalTokens,
          tokensSource,
          neurons: totalNeurons,
          toolCalls,
        };
      }

      if (!useTools || round >= CLOUDFLARE_MAX_TOOL_ROUNDS) {
        return {
          text: "Não foi possível concluir a síntese após o limite interno de etapas de ferramentas. Os resultados coletados foram preservados; continue a solicitação para prosseguir.",
          model: selected.id,
          finishReason: lastFinishReason,
          tokens: totalTokens,
          tokensSource,
          neurons: totalNeurons,
          toolCalls,
          incomplete: true,
        };
      }

      history.push(normalizarMensagemCloudflare(choice.message || {
        role: "assistant",
        content: normalized.text || "",
        tool_calls: normalized.toolCalls,
      }));
      for (const call of normalized.toolCalls) {
        const name = String(call?.function?.name || call?.name || "");
        let resultData;
        let args = {};
        let ok = false;
        try {
          if (toolCalls.length >= CLOUDFLARE_MAX_TOOL_CALLS_PER_TURN) {
            throw new Error("Limite de chamadas de ferramentas desta mensagem atingido; nenhuma nova consulta foi executada.");
          }
          const rawArgs = call?.function?.arguments ?? call?.arguments ?? "{}";
          args = rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs) ? rawArgs : JSON.parse(String(rawArgs));
          if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("Argumentos da ferramenta devem ser um objeto.");
          resultData = await executeTool(name, args, toolContext);
          ok = !(resultData && typeof resultData === "object" && resultData.error) && resultData?.status !== "awaiting_state_token";
        } catch (error) {
          resultData = { error: String(error?.message || error).slice(0, 500), code: error?.code || undefined };
        }
        const toolCallId = String(call?.id || ("cloudflare-tool-" + crypto.randomUUID())).slice(0, 200);
        const pending = resultData?.status === "awaiting_state_token";
        toolCalls.push({ name: name || "ferramenta_desconhecida", ok, status: pending ? "prepared" : ok ? "completed" : "failed", toolCallId: ok || pending ? toolCallId : undefined, evidence: ok ? { toolCallId } : undefined, errorCode: resultData?.code || undefined, summary: resumirResultadoFerramenta(name, resultData, args) });
        let content = JSON.stringify(resultData);
        if (content.length > 12000) content = JSON.stringify({ truncated: true, excerpt: content.slice(0, 11500) });
        history.push({
          role: "tool",
          tool_call_id: toolCallId,
          name: name || "ferramenta_desconhecida",
          content,
        });
      }
    }
  } catch (cause) {
    const status = Number(cause?.status || cause?.statusCode || cause?.upstreamStatus || 0);
    const error = new Error(String(cause?.message || cause || "Falha no Cloudflare Workers AI").slice(0, 700));
    error.upstreamStatus = status >= 400 && status <= 599 ? status : null;
    error.upstreamCode = cause?.code == null ? null : String(cause.code).slice(0, 120);
    error.provider = "Cloudflare Workers AI";
    error.model = selected.id;
    error.actualNeurons = totalNeurons;
    throw error;
  }

  throw new Error("Cloudflare Workers AI encerrou a geração sem conteúdo.");
}
