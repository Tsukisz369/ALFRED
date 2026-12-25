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

function initVoiceStream() {
  const canSpeak = "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if ((!canSpeak && !SpeechRecognition) || document.getElementById("alfred-voice-stream-toggle")) return;
  let enabled = false, recognition = null, mediaRecorder = null, recordingStream = null, speaking = false, lastText = "", observer = null, pendingText = "";
  const queue = [];
  const activeLanguage = () => {
    const lang = String(document.documentElement.lang || document.querySelector("[lang]")?.lang || "pt-BR").toLowerCase();
    return lang.startsWith("en") ? "en-US" : lang.startsWith("es") ? "es-ES" : "pt-BR";
  };
  const speaker = canSpeak ? document.createElement("button") : null;
  const mic = document.createElement("button");
  if (speaker) {
    speaker.id = "alfred-voice-stream-toggle";
    speaker.type = "button";
    speaker.textContent = "Voz: desligada";
    speaker.setAttribute("aria-pressed", "false");
    speaker.title = "Ativar ou interromper a leitura das respostas";
  }
  mic.id = "alfred-voice-stream-mic";
  mic.type = "button";
  mic.textContent = "Ouvir";
  mic.title = "Ditado por voz";
  for (const button of [speaker, mic].filter(Boolean)) Object.assign(button.style, {
    position: "fixed", right: "16px", bottom: button === speaker ? "92px" : "54px",
    zIndex: "1000", background: "#000", color: "#ddd", border: "1px solid #333",
    borderRadius: "999px", padding: "7px 11px", fontSize: "12px",
    fontFamily: "inherit", cursor: "pointer",
  });
  document.body.append(...[speaker, mic].filter(Boolean));
  function stop() {
    queue.length = 0; pendingText = "";
    if (canSpeak) window.speechSynthesis.cancel();
    speaking = false;
  }
  function pump() {
    if (!enabled || !canSpeak || speaking || !queue.length) return;
    const utterance = new SpeechSynthesisUtterance(queue.shift());
    utterance.lang = activeLanguage();
    utterance.onend = utterance.onerror = () => { speaking = false; pump(); };
    speaking = true;
    window.speechSynthesis.speak(utterance);
  }
  function enqueue(text) {
    if (!enabled || !canSpeak) return;
    pendingText += String(text || "");
    const parsed = consumeCompleteSentences(pendingText);
    pendingText = parsed.remainder;
    for (const sentence of parsed.sentences) if (sentence.length < 1800) queue.push(sentence);
    pump();
  }
  if (speaker) speaker.addEventListener("click", () => {
    enabled = !enabled;
    speaker.textContent = enabled ? "Voz: ligada" : "Voz: desligada";
    speaker.setAttribute("aria-pressed", String(enabled));
    if (!enabled) stop();
  });
  const insertTranscript = text => {
    const input = document.querySelector("#input-chat,textarea[name='message']");
    if (input && text) {
      input.value = [input.value, text].filter(Boolean).join(" ");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.focus();
    }
  };
  if (SpeechRecognition) {
    recognition = new SpeechRecognition();
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onstart = () => { stop(); mic.textContent = "Ouvindo…"; };
    recognition.onend = () => { mic.textContent = "Ouvir"; };
    recognition.onresult = event => insertTranscript(String(event.results?.[0]?.[0]?.transcript || "").trim());
    mic.addEventListener("click", () => {
      recognition.lang = activeLanguage();
      try { recognition.start(); } catch { recognition.stop(); }
    });
  } else if ("MediaRecorder" in window && navigator.mediaDevices?.getUserMedia) {
    mic.title = "Ditado alternativo via Cloudflare Whisper";
    mic.addEventListener("click", async () => {
      if (mediaRecorder?.state === "recording") {
        mediaRecorder.stop();
        mic.textContent = "Transcrevendo…";
        return;
      }
      try {
        stop();
        recordingStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "audio/webm";
        mediaRecorder = new MediaRecorder(recordingStream, { mimeType });
        const chunks = [];
        mediaRecorder.ondataavailable = event => { if (event.data?.size) chunks.push(event.data); };
        mediaRecorder.onstop = async () => {
          recordingStream?.getTracks().forEach(track => track.stop());
          recordingStream = null;
          try {
            const blob = new Blob(chunks, { type: mediaRecorder.mimeType || "audio/webm" });
            if (blob.size < 1000) throw new Error("Gravação muito curta para transcrever.");
            const form = new FormData();
            form.append("audio", blob, "alfred-voice.webm");
            const response = await fetch("/api/voice/transcribe", { method: "POST", body: form, credentials: "same-origin" });
            const result = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(result.error || "Transcrição indisponível.");
            insertTranscript(String(result.text || "").trim());
          } catch (error) {
            mic.title = String(error.message || error).slice(0, 180);
          } finally { mic.textContent = "Ouvir"; }
        };
        mediaRecorder.start();
        mic.textContent = "Parar gravação";
      } catch (error) {
        recordingStream?.getTracks().forEach(track => track.stop());
        recordingStream = null;
        mic.title = String(error.message || error).slice(0, 180);
        mic.textContent = "Ouvir";
      }
    });
  } else {
    mic.disabled = true; mic.title = "Ditado por voz indisponível neste navegador"; mic.style.opacity = ".45";
  }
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
  window.addEventListener("alfred:assistant-chunk", event => enqueue(event.detail?.text || ""));
  window.addEventListener("alfred:assistant-complete", () => {
    if (enabled && canSpeak && pendingText.trim()) { queue.push(pendingText.trim()); pendingText = ""; pump(); }
  });
  window.addEventListener("pagehide", () => { stop(); observer?.disconnect(); recognition?.stop?.(); mediaRecorder?.state === "recording" && mediaRecorder.stop(); recordingStream?.getTracks().forEach(track => track.stop()); });
  window.AlfredVoiceStream = { enqueue, stop, splitSpeechSentences };
}

if (typeof window !== "undefined" && typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initVoiceStream, { once: true });
  else initVoiceStream();
}
