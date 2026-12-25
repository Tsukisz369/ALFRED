import test from "node:test";
import assert from "node:assert/strict";
import { createStateToken, validateStateToken } from "../functions/_state-guard.js";

test("state token validates unchanged cloud state for the same user and scope", async () => {
  const state = [{ entity_id: "light.office", state: "on" }];
  const token = await createStateToken({ state, scope: "home-assistant:entities", userId: "user-1", now: 10000 });
  assert.equal(await validateStateToken({ token, state, scope: "home-assistant:entities", userId: "user-1", now: 20000 }), true);
});

test("state token rejects changed state, another user, another scope and expiry", async () => {
  const state = [{ entity_id: "light.office", state: "on" }];
  const token = await createStateToken({ state, scope: "home-assistant:entities", userId: "user-1", now: 10000 });
  assert.equal(await validateStateToken({ token, state: [{ entity_id: "light.office", state: "off" }], scope: "home-assistant:entities", userId: "user-1", now: 20000 }), false);
  assert.equal(await validateStateToken({ token, state, scope: "home-assistant:entities", userId: "user-2", now: 20000 }), false);
  assert.equal(await validateStateToken({ token, state, scope: "github:repo:main", userId: "user-1", now: 20000 }), false);
  assert.equal(await validateStateToken({ token, state, scope: "home-assistant:entities", userId: "user-1", now: 200000 }), false);
});
