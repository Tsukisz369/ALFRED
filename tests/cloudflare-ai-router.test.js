import test from "node:test";
import assert from "node:assert/strict";
import {
  CLOUDFLARE_AI_MODELS,
  CLOUDFLARE_AI_DAILY_BUDGET_NEURONS,
  estimarNeuronasCloudflare,
  reservarCotaCloudflare,
  reconciliarCotaCloudflare,
  resolverModeloCloudflare,
  normalizarRespostaCloudflare,
  normalizarMensagemCloudflare,
  callCloudflareWorkersAI,
  CLOUDFLARE_MAX_TOOL_ROUNDS,
  CLOUDFLARE_MAX_TOOL_CALLS_PER_TURN,
} from "../functions/_cloudflare-ai.js";

test("rota gratuita só aceita modelos explicitamente permitidos", () => {
  assert.equal(resolverModeloCloudflare("cloudflare-glm47").id, "@cf/zai-org/glm-4.7-flash");
  assert.equal(resolverModeloCloudflare("cloudflare-glm47").key, "cloudflare-glm47");
  assert.equal(resolverModeloCloudflare("@cf/google/gemma-4-26b-a4b-it").key, "cloudflare-gemma4");
  assert.equal(resolverModeloCloudflare("cloudflare-gptoss20b").id, "@cf/openai/gpt-oss-20b");
  assert.equal(resolverModeloCloudflare("cloudflare-granite4").id, "@cf/ibm-granite/granite-4.0-h-micro");
  assert.equal(resolverModeloCloudflare("cloudflare-phonellm").id, "@cf/daily-co/phonellm-mini-alpha-2");
  assert.throws(() => resolverModeloCloudflare("@cf/zai-org/glm-5.3"), /não autorizado/);
  assert.ok(Object.values(CLOUDFLARE_AI_MODELS).every(model => model.freeTier === true));
});

test("normaliza resposta OpenAI compatível do Workers AI", () => {
  const result = normalizarRespostaCloudflare({
    choices: [{ message: { content: "  Olá, Kim.  " }, finish_reason: "stop" }],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15, neurons: 2.5 },
  });
  assert.equal(result.text, "Olá, Kim.");
  assert.equal(result.finishReason, "stop");
  assert.equal(result.tokens, 15);
  assert.equal(result.neurons, 2.5);
  assert.deepEqual(result.toolCalls, []);
});

test("normaliza resposta nativa simplificada e estima tokens quando usage não vem", () => {
  const result = normalizarRespostaCloudflare({ response: "Resposta nativa" });
  assert.equal(result.text, "Resposta nativa");
  assert.equal(result.tokens, Math.ceil("Resposta nativa".length / 4));
});

test("executa Workers AI com binding, histórico, orçamento e identidade do usuário", async () => {
  let received;
  const result = await callCloudflareWorkersAI({
    AI: { run: async (model, input) => {
      received = { model, input };
      return { choices: [{ message: { content: "Resposta do GLM" }, finish_reason: "stop" }], usage: { total_tokens: 42 } };
    } },
    model: "@cf/zai-org/glm-4.7-flash",
    messages: [{ role: "user", content: "Olá" }],
    system: "Você é Alfred.",
    maxOutputTokens: 900,
    userId: "user-123",
  });
  assert.equal(received.model, "@cf/zai-org/glm-4.7-flash");
  assert.deepEqual(received.input.messages, [
    { role: "system", content: "Você é Alfred." },
    { role: "user", content: "Olá" },
  ]);
  assert.equal(received.input.max_tokens, 900);
  assert.equal(Object.hasOwn(received.input, "user"), false);
  assert.equal(result.text, "Resposta do GLM");
  assert.equal(result.tokens, 42);
});

test("não tenta modelo pago nem quando binding está disponível", async () => {
  let calls = 0;
  await assert.rejects(() => callCloudflareWorkersAI({
    AI: { run: async () => { calls++; return { response: "não deveria executar" }; } },
    model: "@cf/zai-org/glm-5.3",
    messages: [{ role: "user", content: "oi" }],
  }), /não autorizado/);
  assert.equal(calls, 0);
});

test("usa Gemma 4 gratuito quando o GLM principal está sem capacidade", async () => {
  const calls = [];
  const result = await callCloudflareWorkersAI({
    AI: { run: async (model) => {
      calls.push(model);
      if (calls.length === 1) throw Object.assign(new Error("Model capacity unavailable"), { status: 503 });
      return { choices: [{ message: { content: "Resposta alternativa" } }], usage: { total_tokens: 7 } };
    } },
    model: "cloudflare-glm47",
    messages: [{ role: "user", content: "Olá" }],
  });
  assert.deepEqual(calls, ["@cf/zai-org/glm-4.7-flash", "@cf/google/gemma-4-26b-a4b-it"]);
  assert.equal(result.model, "@cf/google/gemma-4-26b-a4b-it");
  assert.equal(result.text, "Resposta alternativa");
});

test("retorna erro explícito quando o binding não está configurado", async () => {
  await assert.rejects(() => callCloudflareWorkersAI({
    AI: null, model: "@cf/zai-org/glm-4.7-flash", messages: [],
  }), error => error.upstreamStatus === 503 && /não está vinculado/.test(error.message));
});


test("orçamento gratuito reserva no máximo 8.000 Neurons por dia no D1", async () => {
  let sql = "";
  let values = [];
  const db = {
    prepare(statement) {
      sql = statement;
      return { bind(...args) { values = args; return { first: async () => ({ requests: 1, tokens: args[1] }) }; } };
    },
  };
  const reservation = await reservarCotaCloudflare(
    db, "cloudflare-glm47", [{ role: "user", content: "Olá" }], "Você é Alfred.", 1800, Date.UTC(2026, 10, 23)
  );
  assert.equal(reservation.ok, true);
  assert.equal(reservation.budgetNeurons, CLOUDFLARE_AI_DAILY_BUDGET_NEURONS);
  assert.ok(reservation.reserveNeurons > 0);
  assert.ok(reservation.reserveNeurons < 8000);
  assert.match(sql, /ON CONFLICT/);
  assert.match(sql, /tokens \+ excluded\.tokens <= \?/);
  assert.equal(values[3], 8000);
});

test("bloqueia novas chamadas quando o orçamento gratuito diário está esgotado", async () => {
  const db = {
    prepare() { return { bind() { return { first: async () => null }; } }; },
  };
  const result = await reservarCotaCloudflare(db, "cloudflare-gemma4", [{ role: "user", content: "Oi" }], "", 1800);
  assert.equal(result.ok, false);
  assert.equal(result.status, 429);
  assert.match(result.error, /8\.000 de 10\.000 Neurons/);
});

test("falha fechada se D1 não puder controlar a franquia gratuita", async () => {
  const result = await reservarCotaCloudflare(null, "cloudflare-glm47", [], "");
  assert.equal(result.ok, false);
  assert.equal(result.status, 503);
});

test("reconcilia o consumo real de Neurons após a inferência", async () => {
  let sql = "";
  let values = [];
  const db = {
    prepare(statement) {
      sql = statement;
      return { bind(...args) { values = args; return { run: async () => ({ success: true }) }; } };
    },
  };
  await reconciliarCotaCloudflare(db, { ok: true, reserveNeurons: 50, dayStart: 12345 }, 37.2);
  assert.match(sql, /UPDATE alfred_groq_usage_windows/);
  assert.equal(values[0], -12);
  assert.equal(values[2], 12345);
});

test("GLM pode chamar ferramenta autorizada e receber retorno antes da síntese", async () => {
  const inputs = [];
  const reservedModels = [];
  const result = await callCloudflareWorkersAI({
    reserveAdditional: async ({ model }) => reservedModels.push(model),
    AI: { run: async (model, input) => {
      inputs.push(input);
      if (inputs.length === 1) return {
        choices: [{ message: { role: "assistant", content: null, tool_calls: [{
          id: "call-1", type: "function", function: { name: "github_list_files", arguments: "{}" }
        }] }, finish_reason: "tool_calls" }],
        usage: { total_tokens: 12 },
      };
      return { choices: [{ message: { content: "Encontrei os arquivos." }, finish_reason: "stop" }], usage: { total_tokens: 18 } };
    } },
    model: "@cf/zai-org/glm-4.7-flash",
    messages: [{ role: "user", content: "Liste os arquivos" }],
    system: "Você é Alfred.",
    userId: "user-1",
    toolContext: { userId: "user-1" },
    tools: [{ type: "function", function: { name: "github_list_files" } }],
    executeTool: async (name, args, context) => {
      assert.equal(name, "github_list_files");
      assert.deepEqual(args, {});
      assert.equal(context.userId, "user-1");
      return { files: ["README.md"] };
    },
  });
  assert.equal(inputs.length, 2);
  assert.equal(inputs[0].tools[0].function.name, "github_list_files");
  assert.equal(inputs[1].messages.at(-1).role, "tool");
  assert.match(inputs[1].messages.at(-1).content, /README.md/);
  assert.equal(result.text, "Encontrei os arquivos.");
  assert.deepEqual(result.toolCalls, [{ name: "github_list_files", ok: true, summary: "Consulta concluída. Campos retornados: files" }]);
  assert.deepEqual(reservedModels, ["@cf/zai-org/glm-4.7-flash"]);
});


test("normaliza formato nativo de tool_calls retornado pelo Workers AI", () => {
  const result = normalizarRespostaCloudflare({
    response: "",
    tool_calls: [{ name: "github_list_files", arguments: { path: "/" } }],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15, neurons: 0.5 },
  });
  assert.equal(result.toolCalls[0].function.name, "github_list_files");
  assert.deepEqual(result.toolCalls[0].function.arguments, { path: "/" });
  assert.equal(result.tokens, 15);
  assert.equal(result.neurons, 0.5);
});

test("usa Gemma quando GLM termina em raciocínio sem conteúdo final", async () => {
  const calls = [];
  const result = await callCloudflareWorkersAI({
    AI: { run: async model => {
      calls.push(model);
      if (calls.length === 1) return {
        choices: [{ message: { role: "assistant", content: null, reasoning_content: "raciocínio", tool_calls: [] }, finish_reason: "length" }],
        usage: { prompt_tokens: 10, completion_tokens: 128, total_tokens: 138, neurons: 4 },
      };
      return {
        choices: [{ message: { role: "assistant", content: "Resposta final" }, finish_reason: "stop" }],
        usage: { prompt_tokens: 12, completion_tokens: 8, total_tokens: 20, neurons: 1 },
      };
    } },
    model: "cloudflare-glm47",
    messages: [{ role: "user", content: "Responda" }],
  });
  assert.deepEqual(calls, ["@cf/zai-org/glm-4.7-flash", "@cf/google/gemma-4-26b-a4b-it"]);
  assert.equal(result.text, "Resposta final");
  assert.equal(result.neurons, 5);
  assert.equal(result.tokens, 158);
});

test("aceita chamadas nativas de ferramenta do Workers AI e mantém histórico válido", async () => {
  const inputs = [];
  const result = await callCloudflareWorkersAI({
    AI: { run: async (model, input) => {
      inputs.push(input);
      if (inputs.length === 1) return {
        response: "",
        tool_calls: [{ name: "github_list_files", arguments: {} }],
        usage: { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16, neurons: 0.4 },
      };
      return { response: "Arquivos encontrados.", usage: { prompt_tokens: 20, completion_tokens: 6, total_tokens: 26, neurons: 0.6 } };
    } },
    model: "cloudflare-granite4",
    messages: [{ role: "user", content: "Liste arquivos" }],
    toolContext: { userId: "u1" },
    tools: [{ type: "function", function: { name: "github_list_files", parameters: { type: "object", properties: {} } } }],
    executeTool: async name => ({ name, files: ["README.md"] }),
  });
  assert.equal(inputs.length, 2);
  assert.equal(inputs[1].messages.at(-2).role, "assistant");
  assert.equal(inputs[1].messages.at(-1).role, "tool");
  assert.match(inputs[1].messages.at(-1).content, /README.md/);
  assert.equal(result.text, "Arquivos encontrados.");
});


test("fallback gratuito avança de GLM para Gemma e Granite quando não há conteúdo", async () => {
  const calls = [];
  const reservedModels = [];
  const result = await callCloudflareWorkersAI({
    reserveAdditional: async ({ model }) => reservedModels.push(model),
    AI: { run: async model => {
      calls.push(model);
      if (calls.length <= 2) return {
        choices: [{ message: { content: null, reasoning_content: "thinking" }, finish_reason: "length" }],
        usage: { prompt_tokens: 20, completion_tokens: 128, total_tokens: 148, neurons: 2 },
      };
      return {
        choices: [{ message: { content: "Resposta do Granite" }, finish_reason: "stop" }],
        usage: { prompt_tokens: 25, completion_tokens: 12, total_tokens: 37, neurons: 0.2 },
      };
    } },
    model: "cloudflare-glm47",
    messages: [{ role: "user", content: "Responda" }],
  });
  assert.deepEqual(calls, [
    "@cf/zai-org/glm-4.7-flash",
    "@cf/google/gemma-4-26b-a4b-it",
    "@cf/ibm-granite/granite-4.0-h-micro",
  ]);
  assert.equal(result.model, "@cf/ibm-granite/granite-4.0-h-micro");
  assert.equal(result.text, "Resposta do Granite");
  assert.equal(result.neurons, 4.2);
  assert.deepEqual(reservedModels, [
    "@cf/google/gemma-4-26b-a4b-it",
    "@cf/ibm-granite/granite-4.0-h-micro",
  ]);
});

test("reserva Neurons conforme o modelo e a cadeia gratuita de fallback", () => {
  const long = [{ role: "user", content: "a".repeat(10000) }];
  const glm = estimarNeuronasCloudflare("cloudflare-glm47", long, "", 1800);
  const gpt = estimarNeuronasCloudflare("cloudflare-gptoss20b", long, "", 1800);
  const granite = estimarNeuronasCloudflare("cloudflare-granite4", long, "", 1800);
  assert.ok(glm > 0);
  assert.ok(gpt > glm);
  assert.ok(granite > 0);
});


test("GPT-OSS 20B usa a cadeia gratuita de fallback quando a geração vem vazia", async () => {
  const calls = [];
  const reservedModels = [];
  const result = await callCloudflareWorkersAI({
    reserveAdditional: async ({ model }) => reservedModels.push(model),
    AI: { run: async model => {
      calls.push(model);
      if (calls.length === 1) return {
        choices: [{ message: { role: "assistant", content: null }, finish_reason: "length" }],
        usage: { prompt_tokens: 10, completion_tokens: 128, total_tokens: 138, neurons: 3.6 },
      };
      return {
        choices: [{ message: { role: "assistant", content: "Resposta do fallback" }, finish_reason: "stop" }],
        usage: { prompt_tokens: 10, completion_tokens: 8, total_tokens: 18, neurons: 0.5 },
      };
    } },
    model: "cloudflare-gptoss20b",
    messages: [{ role: "user", content: "Explique" }],
  });
  assert.deepEqual(calls, ["@cf/openai/gpt-oss-20b", "@cf/google/gemma-4-26b-a4b-it"]);
  assert.equal(result.text, "Resposta do fallback");
  assert.equal(result.neurons, 4.1);
  assert.deepEqual(reservedModels, ["@cf/google/gemma-4-26b-a4b-it"]);
});


test("Workers AI permite fluxo longo de ferramentas, Context7 obrigatório e síntese final", async () => {
  const inputs = [];
  const executed = [];
  const names = [
    "context7_resolve_library",
    "context7_query_docs",
    "web_search",
    "qa_dataset_search",
    "library_catalog_search",
    "github_list_files",
    "drive_list_files",
    "github_security_scan",
  ];
  const result = await callCloudflareWorkersAI({
    AI: { run: async (model, input) => {
      inputs.push(input);
      const index = inputs.length - 1;
      if (index < names.length) {
        return {
          choices: [{ message: { role: "assistant", content: null, tool_calls: [{
            id: "call-" + index,
            type: "function",
            function: { name: names[index], arguments: JSON.stringify({ query: "teste" }) },
          }] }, finish_reason: "tool_calls" }],
          usage: { total_tokens: 10 },
        };
      }
      return { choices: [{ message: { content: "Relatório integrado concluído." }, finish_reason: "stop" }], usage: { total_tokens: 20 } };
    } },
    model: "cloudflare-glm47",
    messages: [{ role: "user", content: "Execute cinco ferramentas e sintetize." }],
    toolContext: { forceContext7: true, userId: "user-1" },
    tools: names.map(name => ({ type: "function", function: { name } })),
    executeTool: async name => { executed.push(name); return { ok: true, name }; },
  });
  assert.equal(CLOUDFLARE_MAX_TOOL_ROUNDS, 8);
  assert.equal(CLOUDFLARE_MAX_TOOL_CALLS_PER_TURN, 12);
  assert.equal(inputs.length, 9);
  assert.deepEqual(executed, names);
  assert.deepEqual(result.toolCalls.map(({ name, ok }) => ({ name, ok })), names.map(name => ({ name, ok: true })));
  assert.ok(result.toolCalls.every(call => typeof call.summary === "string" && call.summary.length > 0));
  assert.equal(result.text, "Relatório integrado concluído.");
  assert.deepEqual(inputs[0].tool_choice, { type: "function", function: { name: "context7_resolve_library" } });
  assert.deepEqual(inputs[1].tool_choice, { type: "function", function: { name: "context7_query_docs" } });
  assert.equal(inputs[2].tool_choice, undefined);
  assert.ok(inputs[5].tools);
  assert.equal(inputs[8].tools, undefined);
});


test("normaliza mensagens multimodais do histórico antes do próximo round de ferramentas", async () => {
  const inputs = [];
  const result = await callCloudflareWorkersAI({
    AI: { run: async (model, input) => {
      inputs.push(input);
      if (inputs.length === 1) return {
        choices: [{ message: {
          role: "assistant",
          content: [{ type: "text", text: "Vou consultar a ferramenta." }],
          tool_calls: [{ id: "call-array", type: "function", function: { name: "web_search", arguments: JSON.stringify({ query: "teste" }) } }],
        }, finish_reason: "tool_calls" }],
      };
      return { choices: [{ message: { content: "Pesquisa concluída." }, finish_reason: "stop" }] };
    } },
    model: "cloudflare-gptoss20b",
    messages: [{ role: "user", content: "Pesquise." }],
    toolContext: { userId: "u1" },
    tools: [{ type: "function", function: { name: "web_search" } }],
    executeTool: async () => ({ results: [{ title: "Fonte", url: "https://example.org" }] }),
  });
  const secondRound = inputs[1].messages;
  const assistantToolCall = secondRound.find(message => message.role === "assistant" && Array.isArray(message.tool_calls));
  assert.equal(assistantToolCall.content, "Vou consultar a ferramenta.");
  assert.equal(secondRound.at(-1).role, "tool");
  assert.equal(typeof secondRound.at(-1).content, "string");
  assert.equal(result.text, "Pesquisa concluída.");
});

test("normalizador Cloudflare preserva metadados de tool call e converte content estruturado", () => {
  assert.deepEqual(normalizarMensagemCloudflare({
    role: "assistant",
    content: [{ type: "text", text: "trecho" }],
    tool_calls: [{ id: "c1" }],
  }), {
    role: "assistant",
    content: "trecho",
    tool_calls: [{ id: "c1" }],
  });
  assert.deepEqual(normalizarMensagemCloudflare({
    role: "tool", tool_call_id: "c1", name: "web_search", content: [{ text: "resultado" }],
  }), {
    role: "tool", content: "resultado", tool_call_id: "c1", name: "web_search",
  });
});

test("continua a usar Workers AI Free quando só o limite diário de gravações do D1 foi esgotado", async () => {
  const db = {
    prepare() {
      return { bind() { return { first: async () => { throw new Error("D1_ERROR: Your account has exceeded D1's free tier daily row write limit."); } }; } };
    },
  };
  const result = await reservarCotaCloudflare(db, "cloudflare-granite4", [{ role:"user", content:"Olá" }], "", 1800);
  assert.equal(result.ok, true);
  assert.equal(result.tracked, false);
  assert.equal(result.degraded, true);
  assert.equal(result.model, "@cf/ibm-granite/granite-4.0-h-micro");
});

test("não libera Workers AI para erros D1 diferentes do limite de gravações diário", async () => {
  const db = {
    prepare() {
      return { bind() { return { first: async () => { throw new Error("D1_ERROR: no such table: alfred_groq_usage_windows"); } }; } };
    },
  };
  await assert.rejects(
    () => reservarCotaCloudflare(db, "cloudflare-granite4", [], "", 1800),
    /Não foi possível reservar o orçamento gratuito/
  );
});

test("não tenta reconciliar gravações quando a cota foi controlada nativamente pela Cloudflare", async () => {
  let calls = 0;
  const db = { prepare() { calls++; throw new Error("não deveria gravar"); } };
  await reconciliarCotaCloudflare(db, { ok:true, tracked:false, reserveNeurons:20, dayStart:123 }, 10);
  assert.equal(calls, 0);
});
