/**
 * Atlas AI provider catalog.
 * Provider metadata is public; user credentials are never stored here.
 */
export const PROVIDERS = Object.freeze([
  { id:"gemini", name:"Google Gemini", keyPrefixRegex:/^AIza[\w-]{20,}$/, docsUrl:"https://ai.google.dev/gemini-api/docs", createKeyUrl:"https://aistudio.google.com/app/apikey", modelsEndpoint:"https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000", authHeaderFormat:"x-goog-api-key", freeTierNote:"Cotas gratuitas e disponibilidade variam por região e modelo.", kind:"remote" },
  { id:"groq", name:"Groq", keyPrefixRegex:/^gsk_[A-Za-z0-9]{20,}$/, docsUrl:"https://console.groq.com/docs", createKeyUrl:"https://console.groq.com/keys", modelsEndpoint:"https://api.groq.com/openai/v1/models", authHeaderFormat:"Bearer", freeTierNote:"Limites por modelo e conta; consulte sua organização.", kind:"remote" },
  { id:"openrouter", name:"OpenRouter", keyPrefixRegex:/^sk-or-v1-[A-Za-z0-9]{20,}$/, docsUrl:"https://openrouter.ai/docs", createKeyUrl:"https://openrouter.ai/settings/keys", modelsEndpoint:"https://openrouter.ai/api/v1/models", authHeaderFormat:"Bearer", freeTierNote:"Modelos gratuitos têm disponibilidade e limites variáveis.", kind:"remote" },
  { id:"cohere", name:"Cohere", keyPrefixRegex:/^[A-Za-z0-9_-]{30,}$/, docsUrl:"https://docs.cohere.com/", createKeyUrl:"https://dashboard.cohere.com/api-keys", modelsEndpoint:"https://api.cohere.com/v1/models", authHeaderFormat:"Bearer", freeTierNote:"Acesso depende do plano e das permissões da chave.", kind:"remote" },
  { id:"mistral", name:"Mistral AI", keyPrefixRegex:/^[A-Za-z0-9]{25,}$/, docsUrl:"https://docs.mistral.ai/", createKeyUrl:"https://console.mistral.ai/api-keys/", modelsEndpoint:"https://api.mistral.ai/v1/models", authHeaderFormat:"Bearer", freeTierNote:"Consulte os limites do plano e da organização.", kind:"remote" },
  { id:"ollama", name:"Ollama (local)", keyPrefixRegex:null, docsUrl:"https://docs.ollama.com/", createKeyUrl:"https://ollama.com/download", modelsEndpoint:"http://127.0.0.1:11434/api/tags", authHeaderFormat:"none", freeTierNote:"Modelos instalados localmente; requer Ollama em execução.", kind:"local" },
  { id:"lmstudio", name:"LM Studio (local)", keyPrefixRegex:null, docsUrl:"https://lmstudio.ai/docs", createKeyUrl:"https://lmstudio.ai/", modelsEndpoint:"http://127.0.0.1:1234/v1/models", authHeaderFormat:"Bearer optional", freeTierNote:"Modelos carregados no servidor local do LM Studio.", kind:"local" }
]);

export function getProvider(providerId) {
  const provider = PROVIDERS.find(item => item.id === providerId);
  if (!provider) throw new Error(`Provedor não suportado: ${providerId}`);
  return provider;
}

export function detectProviderFromKey(value) {
  if (typeof value !== "string") return null;
  const key = value.trim();
  const matches = PROVIDERS.filter(provider => provider.keyPrefixRegex?.test(key));
  return matches.length === 1 ? matches[0].id : null;
}
