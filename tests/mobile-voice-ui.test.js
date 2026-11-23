import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html=await readFile(new URL("../public/index.html",import.meta.url),"utf8");
const css=await readFile(new URL("../public/design-system.css",import.meta.url),"utf8");
const transcribe=await readFile(new URL("../functions/api/voice/transcribe.js",import.meta.url),"utf8");
const speak=await readFile(new URL("../functions/api/voice/speak.js",import.meta.url),"utf8");

test("composer mantém ferramentas e seletor dentro da caixa de mensagem",()=>{
  const composer=html.slice(html.indexOf('id="composer"'),html.indexOf('id="imagem-pendente"'));
  assert.match(composer,/id="input-chat"/);
  assert.match(composer,/menu-ferramentas composer-menu/);
  assert.match(composer,/id="menu-modelos"/);
  assert.match(composer,/id="select-modelo"/);
  assert.doesNotMatch(html,/<div class="ferramentas-input">/);
});

test("seletor compacto oferece Auto e preserva opções de modelos",()=>{
  assert.match(html,/<summary id="modelo-atual"[^>]*>Auto/);
  for(const value of ["auto","gemini-flash","groq-llama","openrouter-free","minimax"]) {
    assert.ok(html.includes('data-modelo="'+value+'"'),"faltou modelo "+value);
  }
});

test("layout responde ao viewport visual e aos breakpoints móveis",()=>{
  assert.match(html,/visualViewport\?\.addEventListener\("resize",ajustarAlturaVisual/);
  assert.match(html,/@media\(max-width:640px\)/);
  assert.match(html,/env\(safe-area-inset-bottom/);
  assert.match(css,/@media\(max-width:640px\)/);
  assert.match(html,/id="sidebar-backdrop"/);
  assert.match(html,/id="btn-sidebar-fechar"/);
  assert.match(html,/function alternarSidebar\(\)/);
  assert.match(css,/grid-template-columns:repeat\(auto-fit/);
});

test("modo chamada possui estados, mute, saída e rotas bidirecionais",()=>{
  for(const id of ["voice-call-overlay","voice-call-status","voice-transcript","voice-mute","voice-end"]) assert.ok(html.includes('id="'+id+'"'));
  assert.match(html,/getUserMedia/);
  assert.match(html,/MediaRecorder/);
  assert.match(html,/api\/voice\/transcribe/);
  assert.match(html,/api\/voice\/speak/);
  assert.match(html,/SpeechSynthesisUtterance/);
});

test("rotas de áudio exigem sessão, limitam uso e chamam modelos de áudio",()=>{
  for(const source of [transcribe,speak]) {
    assert.match(source,/getUser/);
    assert.match(source,/rateLimit/);
    assert.match(source,/sameOrigin/);
  }
  assert.match(transcribe,/@cf\/openai\/whisper/);
  assert.match(speak,/google\/gemini-3\.1-flash-tts/);
});

test("ligação usa watchdog quando o Safari não inicia ou não termina a síntese nativa", () => {
  const start = html.indexOf("async function reproduzirRespostaChamada");
  const end = html.indexOf("function retomarEscutaChamada", start);
  const voice = html.slice(start, end);
  assert.match(voice, /utterance\.onstart/);
  assert.match(voice, /utterance\.onend/);
  assert.match(voice, /setTimeout\(\(\)=>fallback\("o Safari não iniciou a reprodução"\),7000\)/);
  assert.match(voice, /sintese\.cancel\(\)/);
  assert.match(voice, /reproduzirAudioServidor\(textoFalado\)/);
  assert.match(voice, /Math\.min\(240000/);
});
