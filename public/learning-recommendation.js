(() => {
  "use strict";

  const input = document.getElementById("input-chat");
  const composer = document.querySelector(".area-input");
  const menu = document.getElementById("menu-modelos");
  const panel = menu?.querySelector(".painel-menu");
  if (!input || !composer || !menu || !panel) return;

  const modelMap = {
    "cloudflare:cloudflare-glm47": { preset:"cloudflare-glm47", label:"Cloudflare · GLM-4.7 Flash" },
    "cloudflare:cloudflare-gemma4": { preset:"cloudflare-gemma4", label:"Cloudflare · Gemma 4 26B" },
    "cloudflare:cloudflare-gptoss20b": { preset:"cloudflare-gptoss20b", label:"Cloudflare · GPT-OSS 20B" },
    "cloudflare:cloudflare-granite4": { preset:"cloudflare-granite4", label:"Cloudflare · Granite 4.0 H-Micro" },
    "cloudflare:cloudflare-phonellm": { preset:"cloudflare-phonellm", label:"Cloudflare · PhoneLLM Mini" },
    "gemini:gemini-3.5-flash-lite": { preset:"gemini-lite-35", label:"Gemini · 3.5 Flash Lite" },
    "gemini:gemini-3.1-flash-lite": { preset:"gemini-lite", label:"Gemini · 3.1 Flash Lite" },
    "gemini:gemini-3.8-flash": { preset:"gemini-flash", label:"Gemini · 3.8 Flash" },
    "antigravity:gemini-4-hydrogen": { preset:"antigravity-hydrogen", label:"Antigravity · Gemini 4 Hydrogen" },
    "antigravity:gemini-4-carbon": { preset:"antigravity-carbon", label:"Antigravity · Gemini 4 Carbon" },
    "antigravity:gemini-4-argon": { preset:"antigravity-argon", label:"Antigravity · Gemini 4 Argon" },
    "antigravity:gemini-4-neon": { preset:"antigravity-neon", label:"Antigravity · Gemini 4 Neon" },
    "groq:openai/gpt-oss-20b": { preset:"groq-gemma", label:"Groq · GPT-OSS 20B" },
    "groq:openai/gpt-oss-120b": { preset:"groq-mistral", label:"Groq · GPT-OSS 120B" },
    "groq:allam-2-7b": { preset:"groq-allam", label:"Groq · Allam 2 7B" },
    "groq:qwen/qwen3.8-27b": { preset:"groq-llama", label:"Groq · Qwen 3.8 27B" },
    "openrouter:amazon/ergo-1.0": { preset:"openrouter-ergo", label:"Amazon · Ergo 1.0" },
    "openrouter:openrouter/free": { preset:"openrouter-free", label:"OpenRouter · Free" },
    "cohere:command-r7b-12-2024": { preset:"cohere-r7b", label:"Cohere · Command R7B" },
    "minimax:MiniMax-Text-01": { preset:"minimax", label:"MiniMax · Text-01" }
  };
  const taskLabels = {
    coding:"Programação", research:"Pesquisa", reasoning:"Raciocínio",
    creative:"Criação", translation:"Tradução", general:"Tarefa geral"
  };

  const ui = document.createElement("section");
  ui.id = "learning-recommendation";
  ui.className = "learning-recommendation";
  ui.hidden = true;
  ui.setAttribute("aria-live", "polite");
  ui.innerHTML = `
    <div class="learning-rec-indicator" aria-hidden="true"><span></span></div>
    <div class="learning-rec-copy">
      <div class="learning-rec-heading"><strong>Aprendizagem do Alfred</strong><span id="learning-rec-state">Aguardando sua mensagem</span></div>
      <p id="learning-rec-description">A recomendação aparecerá aqui enquanto você escreve.</p>
    </div>
    <button type="button" id="learning-rec-apply" disabled>Usar sugestão</button>
  `;
  const inputRow = composer.querySelector(".linha-input");
  inputRow?.insertAdjacentElement("afterend", ui);
  if (!inputRow) return;

  const state = ui.querySelector("#learning-rec-state");
  const description = ui.querySelector("#learning-rec-description");
  const apply = ui.querySelector("#learning-rec-apply");
  let timer = 0, controller = null, latestQuery = "", currentSuggestion = null;

  function setState(kind, title, detail, suggestion = null) {
    ui.dataset.state = kind;
    state.textContent = title;
    description.textContent = detail;
    currentSuggestion = suggestion;
    apply.disabled = !suggestion;
    apply.textContent = suggestion ? "Usar sugestão" : "Aguardando";
  }

  function ensureOption(preset, label) {
    let option = panel.querySelector('[data-modelo="' + CSS.escape(preset) + '"]');
    if (!option) {
      option = document.createElement("button");
      option.type = "button";
      option.className = "opcao-modelo";
      option.dataset.modelo = preset;
      option.textContent = label;
      panel.appendChild(option);
      option.addEventListener("click", () => {
        if (typeof window.atualizarSeletorModelo === "function") window.atualizarSeletorModelo(preset);
        menu.removeAttribute("open");
      });
    }
    const select = document.getElementById("select-modelo");
    if (select && !Array.from(select.options).some(item => item.value === preset)) {
      const selectOption = document.createElement("option");
      selectOption.value = preset;
      selectOption.textContent = label;
      select.appendChild(selectOption);
    }
    return option;
  }

  async function analyze() {
    const query = String(input.value || "").trim();
    latestQuery = query;
    if (query.length < 8) {
      ui.hidden = true;
      currentSuggestion = null;
      controller?.abort();
      return;
    }
    ui.hidden = false;
    controller?.abort();
    controller = new AbortController();
    setState("loading", "Analisando a tarefa…", "Classificando o pedido e comparando os modelos disponíveis.");
    try {
      const response = await fetch("/api/learning/recommend", {
        method:"POST",
        credentials:"same-origin",
        cache:"no-store",
        headers:{"Content-Type":"application/json","Accept":"application/json"},
        body:JSON.stringify({q:query.slice(0,12000)}),
        signal:controller.signal
      });
      if (query !== latestQuery) return;
      if (response.status === 401) {
        setState("error","Sessão necessária","Entre novamente no Alfred para receber recomendações.");
        return;
      }
      if (response.status === 429) {
        setState("error","Limite temporário","Aguarde um minuto antes de solicitar outra recomendação.");
        return;
      }
      if (!response.ok) {
        const detail = response.status === 403 ? "A origem desta página não foi autorizada." :
          response.status === 503 ? "O serviço de aprendizagem não está disponível neste momento." :
          "Não foi possível calcular a recomendação (HTTP " + response.status + ").";
        setState("error","Recomendação indisponível",detail);
        return;
      }
      const result = await response.json();
      if (query !== latestQuery) return;
      const model = modelMap[result.recommended];
      if (!model) {
        setState("empty","Nenhum modelo elegível",
          "Tarefa: " + (taskLabels[result.task] || "Tarefa geral") +
          ". Nenhum provedor configurado foi identificado para esta recomendação.");
        return;
      }
      ensureOption(model.preset, model.label);
      const complexity = Number.isFinite(Number(result.complexity)) ? result.complexity : "—";
      const empirical = (result.candidates || []).some(item => item.model_id === result.recommended && Number(item.samples) >= 3);
      const evidence = empirical ? "apoiada pelo histórico (mínimo de 3 execuções)" : "heurística inicial; ainda sem amostra suficiente";
      const selectedPreset = document.getElementById("select-modelo")?.value;
      if (selectedPreset === model.preset) {
        setState("ready","Modelo atual já é a recomendação",
          taskLabels[result.task] + " · complexidade " + complexity + "/8 · " + model.label + " · " + evidence + ". Nenhuma troca é necessária.");
        return;
      }
      setState("ready","Sugestão disponível",
        taskLabels[result.task] + " · complexidade " + complexity + "/8 · " + model.label +
        " · " + evidence + ". O modelo só muda se você clicar em “Usar sugestão”.",
        { ...model, task:result.task, recommended:result.recommended });
    } catch (error) {
      if (error?.name !== "AbortError" && query === latestQuery) {
        setState("error","Falha de conexão","Não foi possível consultar o serviço. Tente novamente.");
      }
    }
  }

  function resetRecommendation() {
    clearTimeout(timer);
    controller?.abort();
    controller = null;
    latestQuery = "";
    currentSuggestion = null;
    ui.hidden = true;
    setState("idle", "Aguardando sua mensagem", "A recomendação aparecerá aqui enquanto você escreve.");
  }

  window.addEventListener("alfred:new-conversation", resetRecommendation);
  window.addEventListener("alfred:message-sent", resetRecommendation);
  window.addEventListener("pageshow", () => {
    if (!String(input.value || "").trim()) resetRecommendation();
  });

  input.addEventListener("input", () => {
    latestQuery = String(input.value || "").trim();
    clearTimeout(timer);
    if (latestQuery.length < 8) {
      controller?.abort();
      ui.hidden = true;
      currentSuggestion = null;
      return;
    }
    ui.hidden = false;
    setState("loading","Aguardando análise…","A recomendação será atualizada conforme você escreve.");
    timer = setTimeout(analyze, 650);
  });

  apply.addEventListener("click", () => {
    if (!currentSuggestion) return;
    const preset = currentSuggestion.preset;
    if (typeof window.atualizarSeletorModelo === "function") {
      window.atualizarSeletorModelo(preset);
      menu.removeAttribute("open");
      setState("applied","Modelo selecionado",
        currentSuggestion.label + " foi selecionado para a próxima mensagem. Você pode alterá-lo no seletor.");
      apply.disabled = true;
    } else {
      setState("error","Não foi possível aplicar","O seletor de modelos não ficou disponível nesta versão da página.");
    }
  });

  input.addEventListener("blur", () => {
    if (!String(input.value || "").trim()) ui.hidden = true;
  });
})();
