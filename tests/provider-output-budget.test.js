import test from "node:test";
import assert from "node:assert/strict";
import { limiteTokensDeSaida, formatarHistoricoAntigravity, extrairTextoAntigravity, normalizarFerramentasOpenAI, parsearArgumentosFerramenta, GEMINI_ACCOUNT_TOOLS, MAX_TOOL_ROUNDS, MAX_TOOL_CALLS_PER_TURN } from "../functions/api/chat.js";
import { readFile } from "node:fs/promises";

const chatSource = await readFile(new URL("../functions/api/chat.js", import.meta.url), "utf8");

test("perguntas comuns mantêm o orçamento padrão de saída", () => {
  assert.equal(limiteTokensDeSaida([{ role: "user", content: "Olá, como vai?" }], "gemini"), 1800);
  assert.equal(limiteTokensDeSaida([{ role: "user", content: "Olá, como vai?" }], "openrouter"), 1500);
});

test("pedidos para compilar conversas recebem orçamento ampliado", () => {
  const messages = [
    { role: "user", content: "Pergunta original e contexto extenso. ".repeat(300) },
    { role: "assistant", content: "Resposta anterior. ".repeat(300) },
    { role: "user", content: "Organize todas as perguntas e respostas desta conversa em um bloco único sem perder nada." }
  ];
  assert.ok(limiteTokensDeSaida(messages, "gemini") > 1800);
  assert.ok(limiteTokensDeSaida(messages, "openrouter") > 1500);
});

test("orçamento ampliado tem teto de dez mil tokens", () => {
  const messages = [
    { role: "user", content: "Material. ".repeat(30000) },
    { role: "user", content: "Compile tudo na íntegra." }
  ];
  assert.equal(limiteTokensDeSaida(messages, "gemini"), 10000);
});

test("rota principal calcula o limite antes de despachar para qualquer provedor", () => {
  const declaration = chatSource.indexOf("const outputLimit = mensagemTrivial ? 128 : limiteTokensDeSaida(mensagensParaProvedor, provider, model);");
  const dispatch = chatSource.indexOf("result = await callGemini(KEYS.gemini, model, mensagensParaProvedor, systemPromptEfetivo, outputLimit, ferramentasDesativadas ? null : { request, env, forceContext7, disableWebSearch: pesquisaJaTemResultados });");
  assert.notEqual(declaration, -1, "o limite é calculado dentro da rota");
  assert.ok(dispatch > declaration, "o limite é calculado antes da primeira chamada de API");
  for (const provider of ["callGemini", "callAntigravity", "callGroq", "callOpenRouter", "callMiniMax", "callCohere"]) {
    assert.match(chatSource, new RegExp(provider + "\\([^;]*outputLimit"));
  }
});

test("Antigravity recebe instruções do Alfred e histórico recente em ordem", () => {
  const input = formatarHistoricoAntigravity([
    { role: "user", content: "Primeira pergunta" },
    { role: "assistant", content: "Primeira resposta" },
    { role: "user", content: "Pergunta final" }
  ], "PERSONA ALFRED");
  assert.ok(input.indexOf("Primeira pergunta") < input.indexOf("Primeira resposta"));
  assert.ok(input.indexOf("Primeira resposta") < input.indexOf("Pergunta final"));
  assert.match(input, /PERSONA ALFRED/);
  assert.match(input, /Responda à última mensagem/);
});

test("Antigravity extrai output_text e aceita respostas estruturadas", () => {
  assert.equal(extrairTextoAntigravity({ output_text: "  Resposta final  " }), "Resposta final");
  assert.equal(extrairTextoAntigravity({ outputs: [{ text: "Parte A" }, { text: "Parte B" }] }), "Parte A\n\nParte B");
  assert.equal(extrairTextoAntigravity({ status: "incomplete" }), "");
});


test("questionário numerado com sessenta itens recebe orçamento suficiente sem palavra-chave de compilação", () => {
  const questions = Array.from({ length: 60 }, (_, i) => `${i + 1}. Explique o conceito e apresente um exemplo.`).join("\n");
  const messages = [{ role: "user", content: `Questionário de avaliação — 60 perguntas\n\n${questions}` }];
  assert.equal(limiteTokensDeSaida(messages, "gemini"), 8800);
  assert.equal(limiteTokensDeSaida(messages, "antigravity"), 8800);
  assert.equal(limiteTokensDeSaida(messages, "openrouter"), 6000);
});

test("perguntas comuns continuam com orçamento padrão", () => {
  assert.equal(limiteTokensDeSaida([{ role: "user", content: "Explique a diferença entre Estado e governo." }], "gemini"), 1800);
});


test("instruções de completude são aplicadas a listas numeradas extensas", () => {
  const source = chatSource;
  assert.match(source, /REQUISITO DE COMPLETUDE/);
  assert.match(source, /Responda a TODOS os itens/);
  assert.match(source, /nunca encerre como se a tarefa estivesse completa/);
  assert.match(source, /systemPromptEfetivo/);
});


test("backend expõe o motivo de encerramento para identificar saídas cortadas", () => {
  assert.ok(chatSource.includes("finalFinishReason = candidate?.finishReason"));
  assert.match(chatSource, /finishReason: data\.choices\?\.\[0\]\?\.finish_reason/);
  assert.match(chatSource, /finishReason: result\.finishReason \|\| null/);
});


test("Groq e OpenRouter executam ferramentas com contexto autenticado e limites", () => {
  assert.match(chatSource, /groqReservation\?\.toolCalling \? \{ request, env, forceContext7, disableWebSearch: pesquisaJaTemResultados \} : null/);
  assert.match(chatSource, /callOpenRouter\(KEYS\.openrouter, model, mensagensParaProvedor, systemPromptEfetivo, outputLimit, ferramentasDesativadas \? null : \{ request, env, forceContext7, disableWebSearch: pesquisaJaTemResultados \}\)/);
  assert.match(chatSource, /: "auto"/);
  assert.match(chatSource, /parallel_tool_calls: false/);
  assert.match(chatSource, /message\.tool_calls/);
  assert.match(chatSource, /executarFerramentaAlfred\(name, args, toolContext\)/);
  assert.match(chatSource, /tool_call_id:/);
  assert.match(chatSource, /toolCalls\.length >= MAX_TOOL_CALLS_PER_TURN/);
});

test("frontend continua automaticamente quando o provedor atinge o limite de saída", async () => {
  const html = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
  assert.match(html, /respostaFoiCortada/);
  assert.match(html, /Continue exatamente do ponto em que parou/);
  assert.match(html, /parte < 3 && respostaFoiCortada/);
  assert.match(html, /textoResposta \+=/);
});


test("Groq e OpenRouter recebem ferramentas no formato OpenAI com schemas normalizados", () => {
  const tools = normalizarFerramentasOpenAI();
  assert.equal(tools.length, GEMINI_ACCOUNT_TOOLS.length);
  assert.equal(tools[0].type, "function");
  assert.equal(tools[0].function.parameters.type, "object");
  assert.equal(tools[1].function.parameters.properties.path.type, "string");
  assert.deepEqual(tools.map(tool => tool.function.name), GEMINI_ACCOUNT_TOOLS.map(tool => tool.name));
});

test("argumentos de ferramentas aceitam apenas objetos JSON válidos", () => {
  assert.deepEqual(parsearArgumentosFerramenta('{"path":"README.md"}'), { path: "README.md" });
  assert.deepEqual(parsearArgumentosFerramenta({ id: "drive-id" }), { id: "drive-id" });
  assert.throws(() => parsearArgumentosFerramenta('["nao","e","objeto"]'), /objeto/);
  assert.throws(() => parsearArgumentosFerramenta("x".repeat(8001)), /inválidos/);
});

test("Groq e OpenRouter recebem contexto autenticado e executam retorno de ferramentas em loop limitado", () => {
  assert.match(chatSource, /callGroq\(KEYS\.groq, model, mensagensParaProvedor, systemPromptEfetivo, groqReservation\?\.maxOutputTokens \|\| outputLimit, ferramentasDesativadas \? null : \(groqReservation\?\.toolCalling \? \{ request, env, forceContext7, disableWebSearch: pesquisaJaTemResultados \} : null\)\)/);
  assert.match(chatSource, /callOpenRouter\(KEYS\.openrouter, model, mensagensParaProvedor, systemPromptEfetivo, outputLimit, ferramentasDesativadas \? null : \{ request, env, forceContext7, disableWebSearch: pesquisaJaTemResultados \}\)/);
  assert.match(chatSource, /: "auto"/);
  assert.match(chatSource, /parallel_tool_calls: false/);
  assert.match(chatSource, /message\.tool_calls/);
  assert.match(chatSource, /executarFerramentaAlfred\(name, args, toolContext\)/);
  assert.match(chatSource, /tool_call_id:/);
  assert.match(chatSource, /toolCalls\.length >= MAX_TOOL_CALLS_PER_TURN/);
});


test("execução de ferramentas suporta pesquisas extensas sem interromper após quatro chamadas", () => {
  assert.equal(MAX_TOOL_ROUNDS, 8);
  assert.equal(MAX_TOOL_CALLS_PER_TURN, 12);
  assert.match(chatSource, /round <= \(toolContext \? MAX_TOOL_ROUNDS : 0\)/);
  assert.match(chatSource, /round <= \(toolsEnabled \? maxRounds : 0\)/);
  assert.match(chatSource, /round < MAX_TOOL_ROUNDS/);
  assert.match(chatSource, /round < maxRounds/);
  assert.doesNotMatch(chatSource, /Limite de quatro chamadas de ferramenta/);
  assert.match(chatSource, /toolCalls\.length >= MAX_TOOL_CALLS_PER_TURN/);
});

test("Context7 obrigatório libera as demais ferramentas depois de resolver e consultar a documentação", () => {
  assert.ok(chatSource.includes('toolContext?.forceContext7 && round === 0'));
  assert.ok(chatSource.includes('toolContext?.forceContext7 && round === 1'));
  assert.ok(chatSource.includes('toolContext?.forceContext7 && round < 2 ? "ANY" : "AUTO"'));
  assert.ok(chatSource.includes('toolContext?.forceContext7 && round === 0'));
  assert.ok(chatSource.includes('toolContext?.forceContext7 && round === 1'));
  assert.ok(chatSource.includes(': "auto"'));
  assert.doesNotMatch(chatSource, /round === 1[\\s\\S]{0,180}: "none"/);
});
