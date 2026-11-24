import test from "node:test";
import assert from "node:assert/strict";
import { rateLimit } from "../functions/_auth.js";

function request(ip = "198.51.100.10") {
  return new Request("https://alfred.example/api/chat", { headers: { "CF-Connecting-IP": ip } });
}

test("rate limit não depende de D1 e permite até o limite configurado", async () => {
  const first = await rateLimit(request(), null, "test-auth-limit", 2, 60, 1_000_000);
  const second = await rateLimit(request(), null, "test-auth-limit", 2, 60, 1_000_100);
  const third = await rateLimit(request(), null, "test-auth-limit", 2, 60, 1_000_200);
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.equal(third.ok, false);
  assert.equal(third.remaining, 0);
  assert.equal(third.backend, "worker-memory");
  assert.equal(third.approximate, true);
});

test("rate limit is isolated by scope and IP", async () => {
  const one = await rateLimit(request("198.51.100.11"), null, "scope-a", 1, 60, 2_000_000);
  const otherScope = await rateLimit(request("198.51.100.11"), null, "scope-b", 1, 60, 2_000_001);
  const otherIp = await rateLimit(request("198.51.100.12"), null, "scope-a", 1, 60, 2_000_002);
  assert.equal(one.ok, true);
  assert.equal(otherScope.ok, true);
  assert.equal(otherIp.ok, true);
});

test("rate limit resets after its window expires", async () => {
  const initial = await rateLimit(request("198.51.100.13"), null, "scope-reset", 1, 10, 3_000_000);
  const blocked = await rateLimit(request("198.51.100.13"), null, "scope-reset", 1, 10, 3_000_001);
  const reset = await rateLimit(request("198.51.100.13"), null, "scope-reset", 1, 10, 3_010_001);
  assert.equal(initial.ok, true);
  assert.equal(blocked.ok, false);
  assert.equal(reset.ok, true);
  assert.equal(reset.remaining, 0);
});
