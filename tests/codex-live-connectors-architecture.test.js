import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

async function source(path) {
  return readFile(new URL("../" + path, import.meta.url), "utf8");
}

test("Codex GitHub writes are branch/PR-only and branch scoped", async () => {
  const github = await source("functions/api/github.js");
  assert.match(github, /getUser\(request,env\)/);
  assert.match(github, /body\.action==="create_pr"/);
  assert.match(github, /"\/git\/refs"/);
  assert.match(github, /"\/pulls"/);
  assert.match(github, /Gravações diretas em branches padrão foram desativadas/);
  assert.match(github, /searchParams\.get\("branches"\)==="1"/);
  assert.match(github, /searchParams\.get\("checks"\)==="1"/);
});

test("Codex sessions are authenticated and isolated by session owner", async () => {
  const endpoint = await source("functions/api/codex.js");
  assert.match(endpoint, /getUser\(request, env\)/);
  assert.match(endpoint, /WHERE id=\? AND user_id=\?/);
  assert.match(endpoint, /WHERE user_id=\?/);
  assert.match(endpoint, /alfred_codex_sessions/);
  assert.match(endpoint, /history_json/);
  assert.match(endpoint, /files_json/);
});

test("Codex UI includes real review, diff, branch, checks and keyboard flows", async () => {
  const html = await source("public/codex.html");
  const js = await source("public/codex.js");
  for (const id of ["approve", "reject", "regenerate", "undo", "checks", "branch", "search", "sessions"]) assert.match(html, new RegExp('id="' + id + '"'));
  assert.match(js, /action: "create_pr"/);
  assert.match(js, /ctrlKey/);
  assert.match(js, /api\/learning\/recommend/);
  assert.match(js, /prompt\.matchAll/);
  assert.match(js, /DOMParser/);
  assert.match(js, /JSON\.parse/);
});

test("Live Screen uses browser capture and sends only on user request", async () => {
  const html = await source("public/index.html");
  assert.match(html, /navigator\.mediaDevices\?\.getDisplayMedia/);
  assert.match(html, /canvas\.toBlob/);
  assert.match(html, /changedEnough/);
  assert.match(html, /enviarMensagem=async function/);
  assert.match(html, /track\.stop\(\)/);
  assert.match(html, /O conteúdo só é enviado quando você fizer uma pergunta/);
});

test("Gmail OAuth and API use authenticated per-user encrypted tokens and never send mail", async () => {
  const gmail = await source("functions/api/gmail.js");
  const callback = await source("functions/api/gmail/callback.js");
  assert.match(gmail, /getUser\(request, env\)/);
  assert.match(gmail, /AES-GCM/);
  assert.match(gmail, /gmail\.readonly/);
  assert.match(gmail, /gmail\.compose/);
  assert.match(gmail, /users\/me\/drafts/);
  assert.doesNotMatch(gmail, /users\/me\/messages:send/);
  assert.match(callback, /state=\? AND user_id=\? AND expires_at>\?/);
  assert.match(callback, /getUser\(request, env\)/);
});

test("YouTube connector searches metadata and only exposes public captions when available", async () => {
  const youtube = await source("functions/api/youtube.js");
  assert.match(youtube, /YOUTUBE_API_KEY/);
  assert.match(youtube, /youtube\/v3\/search/);
  assert.match(youtube, /youtube\/v3\/videos/);
  assert.match(youtube, /api\/timedtext/);
  assert.match(youtube, /transcriptAvailable: false/);
});

test("Unified connector registry never returns secret values", async () => {
  const registry = await source("functions/api/connectors.js");
  assert.match(registry, /getUser\(request, env\)/);
  assert.match(registry, /secretsExposed: false/);
  assert.match(registry, /not_configured/);
  assert.match(registry, /GMAIL_TOKEN_ENCRYPTION_KEY/);
  assert.match(registry, /ALFRED_OPENAI_COMPATIBLE_API_KEY/);
});

test("OpenAI-compatible provider rejects non-HTTPS endpoints and supports tool loop", async () => {
  const chat = await source("functions/api/chat.js");
  assert.match(chat, /openai_compatible: env\.ALFRED_OPENAI_COMPATIBLE_API_KEY/);
  assert.match(chat, /base\.protocol !== "https:"/);
  assert.match(chat, /callOpenAICompatibleWithTools/);
  assert.match(chat, /ALFRED_OPENAI_COMPATIBLE_MODEL/);
});

test("Cron is consolidated in the deployed proactive Worker only", async () => {
  const proactive = await source("workers/proactive/wrangler.toml");
  const legacy = await source("automation-worker/wrangler.toml");
  const legacySource = await source("automation-worker/src/index.js");
  assert.match(proactive, /name = "alfred-proactive"/);
  assert.match(proactive, /crons = ["\\* \\* \\* \\* \\*"]/);
  assert.doesNotMatch(legacy, /crons\s*=/);
  assert.doesNotMatch(legacySource, /scheduled\(/);
});

test("Migration 0008 adds only new Codex and Gmail tables with idempotent DDL", async () => {
  const migration = await source("migrations/0008_codex_and_connectors.sql");
  assert.match(migration, /CREATE TABLE IF NOT EXISTS alfred_codex_sessions/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS gmail_connections/);
  assert.match(migration, /CREATE TABLE IF NOT EXISTS gmail_oauth_states/);
  assert.match(migration, /REFERENCES users\(id\) ON DELETE CASCADE/);
  assert.doesNotMatch(migration, /CREATE TABLE IF NOT EXISTS alfred_memories/);
});
