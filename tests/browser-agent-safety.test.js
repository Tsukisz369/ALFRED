import test from "node:test";
import assert from "node:assert/strict";
import { validatePublicUrl, createObservedState, validateObservedState, requiresConfirmation, clampSteps } from "../workers/browser/src/safety.js";

test("browser URL whitelist allows public HTTP(S) and blocks private targets", () => {
  assert.equal(validatePublicUrl("https://example.com"), "https://example.com/");
  assert.equal(validatePublicUrl("http://127.0.0.1"), null);
  assert.equal(validatePublicUrl("https://192.168.1.4"), null);
  assert.equal(validatePublicUrl("file:///etc/passwd"), null);
});

test("state-bound actions reject changed snapshots and expired tokens", async () => {
  const snapshot = {url:"https://example.com/",title:"Example",interactive:[]};
  const token = await createObservedState(snapshot,1000);
  assert.equal(await validateObservedState(token,snapshot,2000),true);
  assert.equal(await validateObservedState(token,{...snapshot,title:"Changed"},2000),false);
  assert.equal(await validateObservedState(token,snapshot,40000),false);
});

test("sensitive goals require confirmation and step count is capped", () => {
  assert.equal(requiresConfirmation("Faça login e pague"),true);
  assert.equal(clampSteps(99),5);
  assert.equal(clampSteps(0),1);
});
