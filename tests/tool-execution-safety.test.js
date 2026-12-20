import test from "node:test";
import assert from "node:assert/strict";
import { fingerprintToolCall, serializeToolResult } from "../functions/api/chat.js";

test("fingerprintToolCall is stable across object key order", () => {
  assert.equal(
    fingerprintToolCall("web_search", { query: "história", limit: 5 }),
    fingerprintToolCall("web_search", { limit: 5, query: "história" })
  );
});

test("fingerprintToolCall changes when arguments change", () => {
  assert.notEqual(
    fingerprintToolCall("home_control_device", { entity_id: "light.office", confirmed: true }),
    fingerprintToolCall("home_control_device", { entity_id: "light.bedroom", confirmed: true })
  );
});

test("serializeToolResult handles circular values without throwing", () => {
  const circular = { ok: true };
  circular.self = circular;
  const result = JSON.parse(serializeToolResult(circular));
  assert.match(result.error, /não serializável/i);
});

test("serializeToolResult bounds oversized tool output", () => {
  const serialized = serializeToolResult({ text: "x".repeat(10000) }, 1000);
  assert.ok(serialized.length <= 1000);
  assert.equal(JSON.parse(serialized).truncated, true);
});
