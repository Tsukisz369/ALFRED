import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseProviderSseFrame } from "../functions/_chat-sse.js";
test("parses OpenAI-compatible SSE text deltas and completion", () => {
 const delta = parseProviderSseFrame('data: {"choices":[{"delta":{"content":"Olá"}}]}', "groq");
 assert.equal(delta.text, "Olá"); assert.equal(delta.done, false);
 assert.equal(parseProviderSseFrame("data: [DONE]", "groq").done, true);
 assert.equal(parseProviderSseFrame(": keep-alive", "groq").done, false);
});
test("parses Gemini and Cohere provider event payloads", () => {
 const gemini = parseProviderSseFrame('data: {"candidates":[{"content":{"parts":[{"text":"Gemini"}]}}]}', "gemini");
 assert.equal(gemini.text, "Gemini");
 const cohere = parseProviderSseFrame('event: content-delta\ndata: {"type":"content-delta","delta":{"message":{"content":{"text":"Cohere"}}}}', "cohere");
 assert.equal(cohere.text, "Cohere");
});
test("chat keeps JSON as the default and uses JSON parsing when the response is not SSE", async () => {
 const backend = await readFile(new URL("../functions/api/chat.js", import.meta.url), "utf8");
 const frontend = await readFile(new URL("../public/index.html", import.meta.url), "utf8");
 assert.match(backend, /body\.stream === true/);
 assert.match(backend, /if \(upstreamStream\)/);
 assert.match(frontend, /contentType\.includes\("text\/event-stream"\)/);
 assert.match(frontend, /try \{ dados = await r\.json\(\); \}/);
});
test("service worker shell cache is versioned for the streaming frontend", async () => {
 const worker = await readFile(new URL("../public/service-worker.js", import.meta.url), "utf8");
 assert.match(worker, /alfred-shell-v33/);
});