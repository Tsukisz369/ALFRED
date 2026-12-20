import { PROVIDERS, detectProviderFromKey } from "./providers/catalog.js";
import { createKeyVault } from "./key-vault.js";
import { discoverModels } from "./providers/discovery.js";
import { chatWithProvider } from "./providers/chat.js";
import { createConversationStore } from "./conversation-store.js";

const state = new Map();
const root = document.querySelector("#providers");
const all = document.querySelector("#all-models");
const picker = document.querySelector("#model-picker");
const storageName = "atlas.provider-model-cache.v1";
const vault = createKeyVault();
const passInput = document.querySelector("#vault-pass");
const vaultStatus = document.querySelector("#vault-status");
document.querySelector("#vault-create").addEventListener("click", async()=>{try{await vault.initialize(passInput.value);passInput.value="";vaultStatus.textContent="Cofre criado e desbloqueado."; document.dispatchEvent(new Event("atlas-vault-unlocked")); }catch(e){vaultStatus.textContent=e.message;}});
document.querySelector("#vault-unlock").addEventListener("click", async()=>{try{await vault.unlock(passInput.value);passInput.value="";vaultStatus.textContent="Cofre desbloqueado."; document.dispatchEvent(new Event("atlas-vault-unlocked")); }catch(e){vaultStatus.textContent=e.message;}});
document.querySelector("#vault-lock").addEventListener("click",()=>{vault.lock();vaultStatus.textContent="Cofre bloqueado.";});

function renderModels() {
  const rows = [...state.entries()].flatMap(([provider, models]) => models.map(model => ({...model, provider})));
  all.textContent = rows.length ? rows.map(m => `${m.provider} · ${m.name}${m.contextWindow ? ` · contexto ${m.contextWindow.toLocaleString("pt-BR")}` : ""}`).join("\n") : "Nenhum modelo consultado ainda.";
  const selected = picker.value;
  picker.replaceChildren(new Option("Atlas Core Offline · fallback determinístico","atlas-core-offline"));
  for (const model of rows) picker.add(new Option(model.provider+" · "+model.name,model.provider+"|"+model.id));
  if ([...picker.options].some(option=>option.value===selected)) picker.value=selected;
}

function renderCard(provider) {
  const card = document.createElement("article"); card.className = "card";
  const title = document.createElement("h2"); title.textContent = provider.name;
  const note = document.createElement("p"); note.className = "muted"; note.textContent = provider.freeTierNote;
  const link = document.createElement("a"); link.href = provider.createKeyUrl; link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = provider.kind === "local" ? "Instalar / abrir serviço ↗" : "Abrir página oficial da chave ↗";
  const input = document.createElement("input"); input.type = "password"; input.autocomplete = "off"; input.placeholder = provider.kind === "local" ? "Chave opcional (se exigida)" : "Cole a chave de API";
  const actions = document.createElement("div");
  const validate = document.createElement("button"); validate.className = "primary"; validate.textContent = "Validar e descobrir modelos";
  const save = document.createElement("button"); save.textContent = "Salvar chave criptografada"; save.hidden = provider.kind === "local";
  const detect = document.createElement("button"); detect.textContent = "Detectar chave colada";
  const status = document.createElement("div"); status.className = "status"; status.textContent = "Ainda não conectado.";
  const models = document.createElement("div"); models.className = "model-list";
  actions.append(validate, save, ...(provider.keyPrefixRegex ? [detect] : []));
  save.addEventListener("click", async()=>{try{if(provider.kind==="remote" && !input.value.trim())throw new Error("Informe a chave.");if(!vault.isUnlocked())throw new Error("Desbloqueie o cofre local antes de salvar.");await vault.saveKey(provider.id,input.value.trim());input.value="";status.className="status ok";status.textContent="Credencial criptografada e salva neste dispositivo.";}catch(e){status.textContent=e.message;}});
  validate.addEventListener("click", async () => {
    validate.disabled = true; status.textContent = "Consultando o provedor diretamente…";
    try {
      if(provider.kind==="remote" && !input.value.trim()) throw new Error("Informe a chave de API.");
      const found = await discoverModels(provider.id, input.value.trim());
      state.set(provider.id, found); renderModels();
      if(provider.kind==="remote" && vault.isUnlocked()) { await vault.saveKey(provider.id,input.value.trim()); input.value=""; }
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
  document.addEventListener("atlas-vault-unlocked", async()=>{ if(provider.kind!=="remote") return; try { const savedKey=await vault.getKey(provider.id); if(!savedKey) return; status.textContent="Chave local desbloqueada; atualizando catálogo…"; const found=await discoverModels(provider.id,savedKey); state.set(provider.id,found); renderModels(); status.className="status ok"; status.textContent=found.length+" modelos restaurados do provedor."; models.textContent=found.map(m=>m.name).join("\n"); } catch(error) { status.textContent=error.message; } });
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

const chatPrompt = document.querySelector("#chat-prompt");
const chatSend = document.querySelector("#chat-send");
const chatStatus = document.querySelector("#chat-status");
const chatOutput = document.querySelector("#chat-output");
const historyStore = createConversationStore();
const topicsRoot = document.querySelector("#topics");
let activeTopic = null;
let conversation = [];
function renderTopics(rows) {
  topicsRoot.replaceChildren();
  if (!rows.length) { topicsRoot.textContent = "Nenhuma conversa salva neste dispositivo."; return; }
  for (const topic of rows) {
    const row = document.createElement("div"); row.style.display="flex"; row.style.gap="8px"; row.style.alignItems="center"; row.style.margin="6px 0";
    const open = document.createElement("button"); open.textContent = topic.title || "Nova conversa"; open.style.flex="1";
    open.addEventListener("click", async () => {
      activeTopic = await historyStore.get(topic.id);
      conversation = [...(activeTopic?.messages || [])];
      chatOutput.textContent = conversation.map(m => (m.role === "user" ? "Você: " : "Atlas AI: ") + m.content).join("\\n\\n");
      chatStatus.textContent = "Conversa retomada do armazenamento local.";
    });
    const remove = document.createElement("button"); remove.textContent = "Excluir";
    remove.addEventListener("click", async () => {
      if (!confirm("Excluir este tópico e seu histórico local?")) return;
      await historyStore.delete(topic.id);
      if (activeTopic?.id === topic.id) { activeTopic = null; conversation = []; chatOutput.textContent = ""; }
      await refreshTopics();
    });
    row.append(open, remove); topicsRoot.append(row);
  }
}
async function refreshTopics() { renderTopics(await historyStore.list()); }
async function persistConversation() {
  if (!activeTopic) activeTopic = { id: crypto.randomUUID(), title: conversation.find(m => m.role === "user")?.content.slice(0,64) || "Nova conversa", messages: [], createdAt: Date.now() };
  activeTopic.messages = [...conversation]; activeTopic.updatedAt = Date.now();
  await historyStore.save(activeTopic); await refreshTopics();
}
document.querySelector("#new-topic").addEventListener("click", () => { activeTopic = null; conversation = []; chatOutput.textContent = ""; chatStatus.textContent = "Nova conversa local iniciada."; });
refreshTopics().catch(error => { topicsRoot.textContent = "Histórico local indisponível: " + error.message; });
chatSend.addEventListener("click", async()=>{
  const prompt = chatPrompt.value.trim();
  if(!prompt) return;
  chatSend.disabled = true; chatStatus.textContent = "Enviando diretamente ao modelo…";
  conversation.push({role:"user",content:prompt});
  chatOutput.textContent += (chatOutput.textContent ? "\\n\\n" : "") + "Você: " + prompt;
  chatPrompt.value = "";
  try {
    let answer;
    if(picker.value === "atlas-core-offline") {
      const local = globalThis.ALFRED_CORE?.answer(prompt);
      answer = local?.text || "Atlas Core Offline não conseguiu responder a essa consulta.";
    } else {
      const split = picker.value.indexOf("|");
      const providerId = picker.value.slice(0,split);
      const modelId = picker.value.slice(split+1);
      const provider = PROVIDERS.find(item=>item.id===providerId);
      if(!provider) throw new Error("Selecione um modelo válido.");
      let key = "";
      if(provider.kind === "remote") {
        if(!vault.isUnlocked()) throw new Error("Desbloqueie o cofre local para usar a chave salva.");
        key = await vault.getKey(providerId);
        if(!key) throw new Error("Nenhuma chave salva para esse provedor. Conecte e salve a chave primeiro.");
      }
      answer = await chatWithProvider(providerId,modelId,conversation,key);
    }
    conversation.push({role:"assistant",content:answer});
    await persistConversation();
    chatOutput.textContent += "\\n\\nAtlas AI: " + answer;
    chatStatus.textContent = "Resposta recebida.";
  } catch(error) {
    conversation.pop();
    chatStatus.textContent = error.message;
  } finally { chatSend.disabled = false; }
});

async function checkAtlasUpdates() {
  if (!globalThis.__TAURI_INTERNALS__ || import.meta.env.VITE_ATLAS_UPDATER_ENABLED !== "true") return;
  try {
    const updater = await import("@tauri-apps/plugin-updater");
    const process = await import("@tauri-apps/plugin-process");
    const update = await updater.check();
    if (!update) return;
    chatStatus.textContent = "Atualização Atlas AI disponível; instalando com verificação de assinatura…";
    await update.downloadAndInstall();
    chatStatus.textContent = "Atualização instalada. Reiniciando Atlas AI…";
    await process.relaunch();
  } catch (error) {
    console.warn("Atlas updater:", error);
    chatStatus.textContent = "Não foi possível verificar/instalar atualização: " + error.message;
  }
}
checkAtlasUpdates();
