import { PROVIDERS, detectProviderFromKey } from "../src/providers/catalog.js";
import { discoverModels } from "../src/providers/discovery.js";

const state = new Map();
const root = document.querySelector("#providers");
const all = document.querySelector("#all-models");
const storageName = "atlas.provider-model-cache.v1";

function renderModels() {
  const rows = [...state.entries()].flatMap(([provider, models]) => models.map(model => ({...model, provider})));
  all.textContent = rows.length ? rows.map(m => `${m.provider} · ${m.name}${m.contextWindow ? ` · contexto ${m.contextWindow.toLocaleString("pt-BR")}` : ""}`).join("\n") : "Nenhum modelo consultado ainda.";
}

function renderCard(provider) {
  const card = document.createElement("article"); card.className = "card";
  const title = document.createElement("h2"); title.textContent = provider.name;
  const note = document.createElement("p"); note.className = "muted"; note.textContent = provider.freeTierNote;
  const link = document.createElement("a"); link.href = provider.createKeyUrl; link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = provider.kind === "local" ? "Instalar / abrir serviço ↗" : "Abrir página oficial da chave ↗";
  const input = document.createElement("input"); input.type = "password"; input.autocomplete = "off"; input.placeholder = provider.kind === "local" ? "Chave opcional (se exigida)" : "Cole a chave de API";
  const actions = document.createElement("div");
  const validate = document.createElement("button"); validate.className = "primary"; validate.textContent = "Validar e descobrir modelos";
  const detect = document.createElement("button"); detect.textContent = "Detectar chave colada";
  const status = document.createElement("div"); status.className = "status"; status.textContent = "Ainda não conectado.";
  const models = document.createElement("div"); models.className = "model-list";
  actions.append(validate, ...(provider.keyPrefixRegex ? [detect] : []));
  validate.addEventListener("click", async () => {
    validate.disabled = true; status.textContent = "Consultando o provedor diretamente…";
    try {
      const found = await discoverModels(provider.id, input.value.trim());
      state.set(provider.id, found); renderModels();
      status.className = "status ok"; status.textContent = `${found.length} modelos encontrados e adicionados à lista.`;
      models.textContent = found.map(m => m.name + (m.contextWindow ? " · " + m.contextWindow.toLocaleString("pt-BR") + " tokens" : "")).join("\n");
      const cache = Object.fromEntries(state); localStorage.setItem(storageName, JSON.stringify(cache));
    } catch (error) { status.className = "status"; status.textContent = error.message; }
    finally { validate.disabled = false; }
  });
  detect.addEventListener("click", async () => {
    try {
      const clip = await navigator.clipboard.readText();
      const detected = detectProviderFromKey(clip);
      if (detected !== provider.id) { status.textContent = detected ? `A chave parece pertencer a ${detected}; confirme o provedor correto.` : "Prefixo não reconhecido. Cole manualmente e confira o provedor."; return; }
      if (confirm(`Foi detectado um possível token de ${provider.name}. Importar para o campo local? `)) input.value = clip.trim();
      status.textContent = "Importação assistida concluída. Valide para continuar.";
    } catch { status.textContent = "Acesso à área de transferência bloqueado. Cole manualmente."; }
  });
  card.append(title,note,link,input,actions,status,models); root.append(card);
}
PROVIDERS.forEach(renderCard);
try {
  const cached = JSON.parse(localStorage.getItem(storageName) || "{}");
  for (const [provider, models] of Object.entries(cached)) if (PROVIDERS.some(p=>p.id===provider) && Array.isArray(models)) state.set(provider,models);
  renderModels();
} catch { localStorage.removeItem(storageName); }

const telemetry = document.querySelector("#telemetry");
telemetry.checked = false;
telemetry.addEventListener("change", () => {
  localStorage.setItem("atlas.telemetry.optin", telemetry.checked ? "true" : "false");
  document.querySelector("#privacy-status").textContent = telemetry.checked
    ? "Preferência registrada. Nenhum evento é enviado nesta versão."
    : "Telemetria desativada.";
});
