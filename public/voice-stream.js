export function splitSpeechSentences(value) {
  const text = String(value || "").replace(/\r/g, "").trim();
  if (!text) return [];
  const parts = text.match(/[^.!?\n]+[.!?]+(?:["'”’)]*)|[^.!?\n]+$/g) || [];
  return parts.map(part => part.trim()).filter(Boolean);
}

function initVoiceStream() {
  if (!("speechSynthesis" in window) || document.getElementById("alfred-voice-stream-toggle")) return;
  let enabled = false, recognition = null, speaking = false, lastText = "", observer = null;
  const queue = [];
  const speaker = document.createElement("button");
  speaker.id = "alfred-voice-stream-toggle";
  speaker.type = "button";
  speaker.textContent = "Voz: desligada";
  speaker.setAttribute("aria-pressed", "false");
  speaker.title = "Ativar ou interromper a leitura das respostas";
  const mic = document.createElement("button");
  mic.id = "alfred-voice-stream-mic";
  mic.type = "button";
  mic.textContent = "Ouvir";
  mic.title = "Ditado por voz";
  for (const button of [speaker, mic]) Object.assign(button.style, {
    position: "fixed", right: "16px", bottom: button === speaker ? "92px" : "54px",
    zIndex: "1000", background: "#000", color: "#ddd", border: "1px solid #333",
    borderRadius: "999px", padding: "7px 11px", font: "12px inherit", cursor: "pointer",
  });
  document.body.append(speaker, mic);
  function stop() { queue.length = 0; window.speechSynthesis.cancel(); speaking = false; }
  function pump() {
    if (!enabled || speaking || !queue.length) return;
    const text = queue.shift();
    const utterance = new SpeechSynthesisUtterance(text);
    const language = document.documentElement.lang || document.querySelector("[lang]")?.lang || "pt-BR";
    utterance.lang = /^en/i.test(language) ? "en-US" : /^es/i.test(language) ? "es-ES" : "pt-BR";
    utterance.onend = utterance.onerror = () => { speaking = false; pump(); };
    speaking = true;
    window.speechSynthesis.speak(utterance);
  }
  function enqueue(text) {
    if (!enabled) return;
    const sentences = splitSpeechSentences(text);
    for (const sentence of sentences) if (sentence.length < 1800) queue.push(sentence);
    pump();
  }
  speaker.addEventListener("click", () => {
    enabled = !enabled;
    speaker.textContent = enabled ? "Voz: ligada" : "Voz: desligada";
    speaker.setAttribute("aria-pressed", String(enabled));
    if (!enabled) stop();
  });
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SpeechRecognition) {
    recognition = new SpeechRecognition();
    recognition.lang = "pt-BR"; recognition.interimResults = false; recognition.maxAlternatives = 1;
    recognition.onstart = () => { stop(); mic.textContent = "Ouvindo…"; };
    recognition.onend = () => { mic.textContent = "Ouvir"; };
    recognition.onresult = event => {
      const text = String(event.results?.[0]?.[0]?.transcript || "").trim();
      const input = document.querySelector("#input-chat,textarea[name='message']");
      if (input && text) { input.value = [input.value, text].filter(Boolean).join(" "); input.dispatchEvent(new Event("input", { bubbles: true })); input.focus(); }
    };
    mic.addEventListener("click", () => { try { recognition.start(); } catch { recognition.stop(); } });
  } else {
    mic.disabled = true; mic.title = "Reconhecimento de voz indisponível neste navegador";
    mic.style.opacity = ".45";
  }
  const root = document.querySelector("#chat-messages, #messages, main") || document.body;
  observer = new MutationObserver(records => {
    for (const record of records) {
      const changed = record.target instanceof HTMLElement ? record.target.closest("[data-role='assistant'],.assistant-message,.mensagem-assistente,.message.assistant") : null;
      const added = [...record.addedNodes].filter(node => node instanceof HTMLElement);
      const candidates = [...(changed ? [changed] : []), ...added.flatMap(node => [node, ...node.querySelectorAll?.("[data-role='assistant'],.assistant-message,.mensagem-assistente,.message.assistant") || []])];
      for (const item of candidates) {
        const role = item.getAttribute?.("data-role") || "";
        if (role !== "assistant" && !item.matches?.(".assistant-message,.mensagem-assistente,.message.assistant")) continue;
        const text = String(item.innerText || "").trim();
        if (text && text !== lastText) { const delta = text.startsWith(lastText) ? text.slice(lastText.length) : text; lastText = text; enqueue(delta); }
      }
    }
  });
  observer.observe(root, { childList: true, subtree: true, characterData: true });
  window.addEventListener("alfred:assistant-chunk", event => enqueue(event.detail?.text || ""));
  window.addEventListener("pagehide", () => { stop(); observer?.disconnect(); recognition?.stop?.(); });
  window.AlfredVoiceStream = { enqueue, stop, splitSpeechSentences };
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initVoiceStream, { once: true });
  else initVoiceStream();
}
