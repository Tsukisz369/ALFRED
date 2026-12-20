import { getProvider } from "./catalog.js";
import { httpRequest } from "../net/http-client.js";
import { buildGovernancePrompt } from "../governance.js";

function endpointFor(providerId, modelId) {
  const provider = getProvider(providerId);
  if (providerId === "gemini") return "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(modelId) + ":generateContent";
  if (providerId === "ollama") return "http://127.0.0.1:11434/api/chat";
  if (providerId === "lmstudio") return "http://127.0.0.1:1234/v1/chat/completions";
  if (providerId === "cohere") return "https://api.cohere.com/v2/chat";
  return provider.modelsEndpoint.replace(/\/models(?:\?.*)?$/, "/chat/completions");
}

export async function chatWithProvider(providerId, modelId, messages, apiKey = "", options = {}) {
  const provider = getProvider(providerId);
  const fetchImpl = options.request || ((url, init) => httpRequest(url, init, options));
  if (!Array.isArray(messages) || !messages.length) throw new Error("A conversa está vazia.");
  if (provider.kind === "remote" && (!apiKey || typeof apiKey !== "string")) throw new Error("Desbloqueie o cofre e conecte uma chave válida.");
  const headers = { "Content-Type": "application/json", Accept: "application/json" };
  if (providerId === "gemini") headers["x-goog-api-key"] = apiKey;
  else if (provider.kind === "remote" || (providerId === "lmstudio" && apiKey)) headers.Authorization = "Bearer " + apiKey;
  const governedMessages = [{ role:"system", content: buildGovernancePrompt({ task: options.task || "conversa geral", toolsEnabled:false }) }, ...messages.filter(m=>m.role!=="system"), ...messages.filter(m=>m.role==="system")];
  let body;
  if (providerId === "gemini") {
    const system = governedMessages.filter(m => m.role === "system").map(m => String(m.content)).join("\n");
    body = { contents: governedMessages.filter(m => m.role !== "system").map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: String(m.content) }] })) };
    if (system) body.systemInstruction = { parts: [{ text: system }] };
  } else if (providerId === "ollama") {
    body = { model: modelId, messages: governedMessages.map(m => ({ role: m.role, content: String(m.content) })), stream: false };
  } else if (providerId === "cohere") {
    body = { model: modelId, messages: governedMessages.map(m => ({ role: m.role === "assistant" ? "assistant" : m.role === "system" ? "system" : "user", content: String(m.content) })) };
  } else {
    body = { model: modelId, messages: governedMessages.map(m => ({ role: m.role, content: String(m.content) })), stream: false };
  }
  const response = await fetchImpl(endpointFor(providerId, modelId), { method: "POST", headers, body: JSON.stringify(body), signal: options.signal });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new Error("Chave inválida ou sem permissão (HTTP " + response.status + ").");
    throw new Error("O provedor recusou a solicitação (HTTP " + response.status + ").");
  }
  const payload = await response.json();
  const text = providerId === "gemini" ? payload.candidates?.[0]?.content?.parts?.map(p=>p.text||"").join("")
    : providerId === "ollama" ? payload.message?.content
    : providerId === "cohere" ? payload.message?.content?.map(p=>p.text||"").join("")
    : payload.choices?.[0]?.message?.content;
  if (typeof text !== "string" || !text.trim()) throw new Error("O provedor retornou uma resposta vazia ou incompatível.");
  return text.trim();
}
