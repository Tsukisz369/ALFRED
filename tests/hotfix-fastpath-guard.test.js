import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { enforceLocalGreeting } from "../functions/_identity-core.js";

const ROOT = new URL("../", import.meta.url);

test("chat completion has no dangling fastPathGuard identifier", async () => {
  const source = await readFile(new URL("functions/api/chat.js", ROOT), "utf8");
  assert.doesNotMatch(source, /fastPathGuard/);
  assert.match(source, /const guardedResponse = buildGuardedResponse\(responseBeforeGuard/);
  assert.match(source, /responseGuard: guardedResponse\.responseGuard/);
});

test("Groq dispatch passes the provider transport and all arguments in order", async () => {
  const source = await readFile(new URL("functions/api/chat.js", ROOT), "utf8");
  assert.match(source, /callGroq\(providerTransport, logicalAlias, model, mensagensParaProvedor, systemPromptEfetivo/);
});

test("retired MiniMax-Text-01 is rejected before provider dispatch and removed from UI", async () => {
  const [chat, html] = await Promise.all([
    readFile(new URL("functions/api/chat.js", ROOT), "utf8"),
    readFile(new URL("public/index.html", ROOT), "utf8"),
  ]);
  assert.match(chat, /provider === "minimax".*410/s);
  assert.doesNotMatch(html, /MiniMax-Text-01|data-modelo="minimax"|value="minimax"/i);
});

test("voice module cleans legacy floating pills and only mounts in the composer", async () => {
  const source = await readFile(new URL("public/voice-stream.js", ROOT), "utf8");
  assert.match(source, /removeLegacyFloatingVoiceControls\(\)/);
  assert.match(source, /#composer \.composer-acoes/);
  assert.match(source, /actions\.insertBefore\(speaker/);
  assert.match(source, /legacyControlObserver/);
  assert.doesNotMatch(source, /position:\s*"fixed"|textContent\s*=\s*"Voz: desligada"|textContent\s*=\s*"Ouvir"/);
});

test("service worker v44 forces activation, claims clients and removes old shell caches", async () => {
  const [sw, html] = await Promise.all([
    readFile(new URL("public/service-worker.js", ROOT), "utf8"),
    readFile(new URL("public/index.html", ROOT), "utf8"),
  ]);
  assert.match(sw, /alfred-shell-v44/);
  assert.match(sw, /skipWaiting\(\)/);
  assert.match(sw, /clients\.claim\(\)/);
  assert.match(sw, /key\.startsWith\(CACHE_PREFIX\).*key !== CACHE_NAME/);
  assert.match(sw, /voice-stream\.js\?v=42/);
  assert.match(html, /service-worker\.js\?v=44/);
  assert.match(html, /voice-stream\.js\?v=42/);
  assert.match(html, /updateViaCache:"none"/);
});
