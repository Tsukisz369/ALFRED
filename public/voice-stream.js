export function splitSpeechSentences(value) {
  const text = String(value || "").replace(/\r/g, "").trim();
  if (!text) return [];
  const pattern = /[^.!?\n]+[.!?]+(?:["'”’)]*)|[^\n]+(?=\n)/g;
  return [...text.matchAll(pattern)].map(match => match[0].trim()).filter(Boolean);
}

function consumeCompleteSentences(value) {
  const text = String(value || "");
  const pattern = /[^.!?\n]+[.!?]+(?:["'”’)]*)|[^\n]+(?=\n)/g;
  const matches = [...text.matchAll(pattern)];
  if (!matches.length) return { sentences: [], remainder: text };
  const last = matches[matches.length - 1];
  const consumed = last.index + last[0].length;
  return { sentences: matches.map(match => match[0].trim()).filter(Boolean), remainder: text.slice(consumed).replace(/^\s+/, "") };
}

function removeLegacyFloatingVoiceControls(root = document) {
  const composer = document.querySelector("#composer");
  const candidates = root.querySelectorAll?.("button, [role='button']") || [];
  for (const control of candidates) {
    if (composer?.contains(control)) continue;
    const id = String(control.id || "");
    const label = String(control.textContent || "").trim();
    const floating = control.style?.position === "fixed" || control.matches?.('[style*="position: fixed"]');
    if (id === "alfred-voice-stream-mic" || id === "alfred-voice-stream-toggle" || ((label === "Voz: desligada" || label === "Ouvir") && floating)) control.remove();
  }
}

function initVoiceStream() {
  removeLegacyFloatingVoiceControls();
  const actions = document.querySelector("#composer .composer-acoes");
  const canSpeak = "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";
  if (!canSpeak || !actions || document.getElementById("alfred-voice-stream-toggle")) return;

  let enabled = false, speaking = false, lastText = "", observer = null, pendingText = "";
  const queue = [];
  const activeLanguage = () => {
    const lang = String(document.documentElement.lang || "pt-BR").toLowerCase();
    return lang.startsWith("en") ? "en-GB" : lang.startsWith("es") ? "es-ES" : "pt-BR";
  };

  const speaker = document.createElement("button");
  speaker.id = "alfred-voice-stream-toggle";
  speaker.type = "button";
  speaker.className = "btn-voz alfred-voice-toggle";
  speaker.setAttribute("aria-label", "Ativar leitura em voz alta");
  speaker.setAttribute("aria-pressed", "false");
  speaker.title = "Ativar leitura das respostas";
  speaker.dataset.active = "false";
  speaker.innerHTML = '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>';
  Object.assign(speaker.style, {
    width: "34px", height: "34px", minWidth: "34px", flex: "0 0 34px",
    display: "inline-flex", alignItems: "center", justifyContent: "center",
    padding: "0", border: "0", borderRadius: "50%", background: "transparent",
    color: "#a1a1aa", cursor: "pointer",
  });
  actions.insertBefore(speaker, actions.querySelector("#btn-enviar") || null);

  function stop() {
    queue.length = 0;
    pendingText = "";
    window.speechSynthesis.cancel();
    speaking = false;
  }
  function pump() {
    if (!enabled || speaking || !queue.length) return;
    const utterance = new SpeechSynthesisUtterance(queue.shift());
    utterance.lang = activeLanguage();
    utterance.rate = 0.96;
    utterance.onend = utterance.onerror = () => { speaking = false; pump(); };
    speaking = true;
    window.speechSynthesis.speak(utterance);
  }
  function enqueue(text) {
    if (!enabled) return;
    pendingText += String(text || "");
    const parsed = consumeCompleteSentences(pendingText);
    pendingText = parsed.remainder;
    for (const sentence of parsed.sentences) if (sentence.length < 1800) queue.push(sentence);
    pump();
  }

  speaker.addEventListener("click", () => {
    enabled = !enabled;
    speaker.dataset.active = String(enabled);
    speaker.setAttribute("aria-pressed", String(enabled));
    speaker.setAttribute("aria-label", enabled ? "Desativar leitura em voz alta" : "Ativar leitura em voz alta");
    speaker.title = enabled ? "Interromper a leitura das respostas" : "Ativar leitura das respostas";
    speaker.style.color = enabled ? "#f4f4f5" : "#a1a1aa";
    if (!enabled) stop();
  });

  const root = document.querySelector("#mensagens, #chat-messages, #messages, main") || document.body;
  const selector = "[data-role='assistant'],.assistant-message,.mensagem-assistente,.message.assistant,.msg.alfred";
  observer = new MutationObserver(records => {
    for (const record of records) {
      const target = record.target instanceof Element ? record.target : record.target.parentElement;
      const changed = target?.closest(selector);
      const added = [...record.addedNodes].filter(node => node instanceof HTMLElement);
      const candidates = [...(changed ? [changed] : []), ...added.flatMap(node => [node, ...node.querySelectorAll?.(selector) || []])];
      for (const item of candidates) {
        if (!item.matches?.(selector)) continue;
        const text = String(item.innerText || "").trim();
        if (text && text !== lastText) {
          const delta = text.startsWith(lastText) ? text.slice(lastText.length) : text;
          lastText = text;
          enqueue(delta);
        }
      }
    }
  });
  observer.observe(root, { childList: true, subtree: true, characterData: true });
  const legacyControlObserver = new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) {
      if (node instanceof Element) {
        removeLegacyFloatingVoiceControls(node.parentElement || document);
        removeLegacyFloatingVoiceControls(node);
      }
    }
  });
  legacyControlObserver.observe(document.body, { childList: true, subtree: true });
  window.addEventListener("alfred:assistant-chunk", event => enqueue(event.detail?.text || ""));
  window.addEventListener("alfred:assistant-complete", () => {
    if (enabled && pendingText.trim()) { queue.push(pendingText.trim()); pendingText = ""; pump(); }
  });
  window.addEventListener("pagehide", () => { stop(); observer?.disconnect(); legacyControlObserver.disconnect(); });
  window.AlfredVoiceStream = { enqueue, stop, splitSpeechSentences };
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initVoiceStream, { once: true });
  else initVoiceStream();
}
