export const CLOUDFLARE_AI_MODELS = Object.freeze({
  "cloudflare-glm47": {
    id: "@cf/zai-org/glm-4.7-flash",
    label: "GLM-4.7 Flash",
    freeTier: true,
    toolCalling: true,
  },
  "cloudflare-llama32-3b": {
    id: "@cf/meta/llama-3.2-3b-instruct",
    label: "Llama 3.2 3B",
    freeTier: true,
    toolCalling: false,
  },
});

const MODELS_BY_ID = new Map(Object.entries(CLOUDFLARE_AI_MODELS).map(([key, value]) => [value.id, { key, ...value }]));

export function resolverModeloCloudflare(model) {
  const found = CLOUDFLARE_AI_MODELS[model] || MODELS_BY_ID.get(model);
  if (!found || found.freeTier !== true) {
    throw new Error("Modelo Workers AI não autorizado na rota gratuita do Alfred.");
  }
  return found;
}

export function normalizarRespostaCloudflare(data) {
  const choice = data?.choices?.[0] || data?.result?.choices?.[0] || null;
  const message = choice?.message || {};
  const text = typeof message.content === "string"
    ? message.content
    : Array.isArray(message.content)
      ? message.content.map(part => typeof part === "string" ? part : part?.text || "").join("")
      : typeof data?.response === "string"
        ? data.response
        : typeof data?.result?.response === "string"
          ? data.result.response
          : "";
  const usage = data?.usage || data?.result?.usage || {};
  return {
    text: text.trim(),
    finishReason: choice?.finish_reason || data?.finish_reason || null,
    tokens: Number(usage.total_tokens || usage.totalTokens || (Number(usage.prompt_tokens || 0) + Number(usage.completion_tokens || 0))) || Math.max(1, Math.ceil(text.length / 4)),
    toolCalls: Array.isArray(message.tool_calls) ? message.tool_calls : [],
  };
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
  let lastFinishReason = null;

  try {
    for (let round = 0; round < (useTools ? 3 : 1); round++) {
      const input = {
        messages: history,
        max_completion_tokens: Math.max(128, Math.min(Number(maxOutputTokens) || 1800, 6000)),
        temperature: 0.2,
        user: String(userId || "alfred-user").slice(0, 64),
        ...(useTools ? { tools, tool_choice: "auto", parallel_tool_calls: false } : {}),
      };
      let result;
      try {
        result = await AI.run(selected.id, input);
      } catch (cause) {
        const status = Number(cause?.status || cause?.statusCode || 0);
        const capacityFailure = status === 503 || status === 529 || /capacity|overloaded|temporarily unavailable|model unavailable/i.test(String(cause?.message || ""));
        if (selected.key !== "cloudflare-llama32-3b" && capacityFailure) {
          selected = resolverModeloCloudflare("cloudflare-llama32-3b");
          useTools = false;
          tools = undefined;
          result = await AI.run(selected.id, { ...input, tools: undefined, tool_choice: undefined, parallel_tool_calls: undefined });
        } else {
          throw cause;
        }
      }
      const normalized = normalizarRespostaCloudflare(result);
      totalTokens += normalized.tokens;
      const choice = result?.choices?.[0] || result?.result?.choices?.[0] || {};
      lastFinishReason = normalized.finishReason || lastFinishReason;

      if (!normalized.toolCalls.length) {
        if (!normalized.text) throw new Error("Cloudflare Workers AI retornou uma resposta vazia.");
        return {
          text: normalized.text,
          model: selected.id,
          finishReason: lastFinishReason,
          tokens: totalTokens,
          toolCalls,
        };
      }

      if (!useTools || round === 2) {
        return {
          text: "A consulta solicitou mais etapas de ferramentas do que o limite desta mensagem permite. Divida a solicitação em partes.",
          model: selected.id,
          finishReason: lastFinishReason,
          tokens: totalTokens,
          toolCalls,
        };
      }

      history.push(choice.message);
      for (const call of normalized.toolCalls.slice(0, 4 - toolCalls.length)) {
        const name = String(call?.function?.name || "");
        let resultData;
        let ok = false;
        try {
          const rawArgs = call?.function?.arguments || "{}";
          const args = rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs) ? rawArgs : JSON.parse(String(rawArgs));
          if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("Argumentos da ferramenta devem ser um objeto.");
          resultData = await executeTool(name, args, toolContext);
          ok = true;
        } catch (error) {
          resultData = { error: String(error?.message || error).slice(0, 500) };
        }
        toolCalls.push({ name: name || "ferramenta_desconhecida", ok });
        let content = JSON.stringify(resultData);
        if (content.length > 12000) content = JSON.stringify({ truncated: true, excerpt: content.slice(0, 11500) });
        history.push({
          role: "tool",
          tool_call_id: String(call?.id || "cloudflare-tool-" + toolCalls.length).slice(0, 200),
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
    throw error;
  }

  throw new Error("Cloudflare Workers AI encerrou a geração sem conteúdo.");
}
