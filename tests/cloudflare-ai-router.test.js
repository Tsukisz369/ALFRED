import test from "node:test";
import assert from "node:assert/strict";
import {
  CLOUDFLARE_AI_MODELS,
  resolverModeloCloudflare,
  normalizarRespostaCloudflare,
  callCloudflareWorkersAI,
} from "../functions/_cloudflare-ai.js";

test("rota gratuita só aceita modelos explicitamente permitidos", () => {
  assert.equal(resolverModeloCloudflare("cloudflare-glm47").id, "@cf/zai-org/glm-4.7-flash");
  assert.equal(resolverModeloCloudflare("@cf/meta/llama-3.2-3b-instruct").key, "cloudflare-llama32-3b");
  assert.throws(() => resolverModeloCloudflare("@cf/zai-org/glm-5.3"), /não autorizado/);
  assert.ok(Object.values(CLOUDFLARE_AI_MODELS).every(model => model.freeTier === true));
});

test("normaliza resposta OpenAI compatível do Workers AI", () => {
  const result = normalizarRespostaCloudflare({
    choices: [{ message: { content: "  Olá, Kim.  " }, finish_reason: "stop" }],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  });
  assert.equal(result.text, "Olá, Kim.");
  assert.equal(result.finishReason, "stop");
  assert.equal(result.tokens, 15);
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
  assert.equal(received.input.max_completion_tokens, 900);
  assert.equal(received.input.user, "user-123");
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

test("usa o modelo leve gratuito quando o modelo principal está sem capacidade", async () => {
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
  assert.deepEqual(calls, ["@cf/zai-org/glm-4.7-flash", "@cf/meta/llama-3.2-3b-instruct"]);
  assert.equal(result.model, "@cf/meta/llama-3.2-3b-instruct");
  assert.equal(result.text, "Resposta alternativa");
});

test("retorna erro explícito quando o binding não está configurado", async () => {
  await assert.rejects(() => callCloudflareWorkersAI({
    AI: null, model: "@cf/zai-org/glm-4.7-flash", messages: [],
  }), error => error.upstreamStatus === 503 && /não está vinculado/.test(error.message));
});

test("GLM pode chamar ferramenta autorizada e receber retorno antes da síntese", async () => {
  const inputs = [];
  const result = await callCloudflareWorkersAI({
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
  assert.deepEqual(result.toolCalls, [{ name: "github_list_files", ok: true }]);
});
