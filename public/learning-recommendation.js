(() => {
  "use strict";

  const input = document.getElementById("input-chat");
  const automaticOption = document.querySelector('.opcao-modelo[data-modelo="auto"] small');
  if (!input || !automaticOption) return;

  const defaultLabel = "Escolha automática";
  const modelLabels = {
    "cloudflare:cloudflare-glm47": "Cloudflare · GLM-4.7 Flash",
    "cloudflare:cloudflare-gemma4": "Cloudflare · Gemma 4 26B",
    "cloudflare:cloudflare-gptoss20b": "Cloudflare · GPT-OSS 20B",
    "cloudflare:cloudflare-granite4": "Cloudflare · Granite 4.0 H-Micro",
    "cloudflare:cloudflare-phonellm": "Cloudflare · PhoneLLM Mini",
    "gemini:gemini-3.5-flash-lite": "Gemini · 3.5 Flash Lite",
    "gemini:gemini-3.1-flash-lite": "Gemini · 3.1 Flash Lite",
    "gemini:gemini-3.8-flash": "Gemini · 3.8 Flash",
    "antigravity:gemini-4-hydrogen": "Antigravity · Gemini 4 Hydrogen",
    "antigravity:gemini-4-carbon": "Antigravity · Gemini 4 Carbon",
    "antigravity:gemini-4-argon": "Antigravity · Gemini 4 Argon",
    "antigravity:gemini-4-neon": "Antigravity · Gemini 4 Neon",
    "groq:openai/gpt-oss-20b": "Groq · GPT-OSS 20B",
    "groq:openai/gpt-oss-120b": "Groq · GPT-OSS 120B",
    "groq:allam-2-7b": "Groq · Allam 2 7B",
    "groq:qwen/qwen3.8-27b": "Groq · Qwen 3.8 27B",
    "openrouter:openrouter/free": "OpenRouter · Free",
    "cohere:command-r7b-12-2024": "Cohere · Command R7B",
    "minimax:MiniMax-Text-01": "MiniMax · Text-01"
  };

  let timer = 0;
  let controller = null;
  let latestQuery = "";

  function reset() {
    automaticOption.textContent = defaultLabel;
    automaticOption.title = "";
  }

  async function recommend() {
    const query = String(input.value || "").trim();
    latestQuery = query;
    if (query.length < 8) {
      controller?.abort();
      reset();
      return;
    }

    controller?.abort();
    controller = new AbortController();
    automaticOption.textContent = "Analisando tarefa…";

    try {
      const response = await fetch("/api/learning/recommend", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({ q: query.slice(0, 12000) }),
        signal: controller.signal
      });
      if (!response.ok) {
        if (response.status === 401 || response.status === 429) reset();
        else automaticOption.textContent = defaultLabel;
        return;
      }
      const result = await response.json();
      if (query !== latestQuery) return;
      const label = modelLabels[result.recommended];
      if (!label) {
        reset();
        return;
      }
      automaticOption.textContent = "Sugestão: " + label;
      automaticOption.title = "Recomendação informativa; o modelo não será alterado automaticamente.";
    } catch (error) {
      if (error?.name !== "AbortError") reset();
    }
  }

  input.addEventListener("input", () => {
    latestQuery = String(input.value || "").trim();
    clearTimeout(timer);
    if (latestQuery.length < 8) {
      controller?.abort();
      reset();
      return;
    }
    timer = setTimeout(recommend, 900);
  });

  input.addEventListener("blur", () => {
    if (!String(input.value || "").trim()) reset();
  });
})();
