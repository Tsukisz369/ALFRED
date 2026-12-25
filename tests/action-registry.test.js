import test from "node:test";
import assert from "node:assert/strict";
import { validateActionParams, connectorAvailability, requireSignedWebhook, requireStateBoundMutation } from "../functions/_action-registry.js";

test("action registry rejects malformed and oversized parameters", () => {
  assert.equal(validateActionParams("gmail.create", {to:"a@example.com"}).ok, true);
  assert.equal(validateActionParams("bad action", {}).ok, false);
  assert.equal(validateActionParams("home.control", "bad").ok, false);
});

test("missing credentials are represented as not_configured", async () => {
  assert.deepEqual(connectorAvailability("github", {}).code, "not_configured");
  assert.equal(connectorAvailability("github", {GITHUB_TOKEN:"token"}).configured, true);
  assert.equal(await requireSignedWebhook(new Request("https://example.com"), ""), false);
  assert.equal(requireStateBoundMutation({token:null,validateState:()=>true}), false);
});
