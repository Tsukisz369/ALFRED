import test from "node:test";
import assert from "node:assert/strict";
import { onRequestGet } from "../functions/api/version.js";

test("public version endpoint returns Pages commit and disables caching",async()=>{
  const response=await onRequestGet({env:{CF_PAGES_COMMIT_SHA:"abc123"}});
  const data=await response.json();
  assert.equal(data.version,"abc123");
  assert.match(response.headers.get("cache-control"),/no-store/);
});

test("version endpoint fails closed to null when deployment metadata is unavailable",async()=>{
  const response=await onRequestGet({env:{}});
  const data=await response.json();
  assert.equal(data.version,null);
});
