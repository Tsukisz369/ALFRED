import test from "node:test";
import assert from "node:assert/strict";
import { buildCouncilAuditPrompt, normalizeCouncilAudit, councilFallback } from "../functions/_council.js";

test("Council approves a well-formed audit with no material issues",()=>{
  const result=normalizeCouncilAudit('{"status":"approved","issues":[],"confidenceDelta":0.08}',{verifierProvider:"groq",latencyMs:143});
  assert.equal(result.status,"approved");
  assert.equal(result.issues.length,0);
  assert.equal(result.verifierProvider,"groq");
  assert.equal(result.latencyMs,143);
});

test("Council flags reported issues and clamps confidence delta",()=>{
  const result=normalizeCouncilAudit('{"status":"flagged","issues":[{"severity":"high","message":"Unsupported claim","evidence":"paragraph 2"}],"confidenceDelta":9}',{verifierProvider:"gemini"});
  assert.equal(result.status,"flagged");
  assert.equal(result.issues[0].severity,"high");
  assert.equal(result.confidenceDelta,0.25);
});

test("Council fails closed on malformed verifier output",()=>{
  const result=normalizeCouncilAudit("I think it looks fine.",{verifierProvider:"cohere"});
  assert.equal(result.status,"flagged");
  assert.ok(result.issues.length>0);
  assert.equal(result.confidenceDelta,-0.15);
});

test("Council gracefully flags unavailable independent verification",()=>{
  const result=councilFallback(null);
  assert.equal(result.status,"flagged");
  assert.equal(result.verifierProvider,null);
  assert.equal(result.issues[0].severity,"medium");
});

test("Council prompt includes question, source answer and governance policy",()=>{
  const prompt=buildCouncilAuditPrompt({question:"What is the claim?",primaryResponse:"The claim is true.",primaryProvider:"gemini"});
  assert.match(prompt,/What is the claim/);
  assert.match(prompt,/The claim is true/);
  assert.match(prompt,/GOVERNANÇA ALFRED/);
  assert.throws(()=>buildCouncilAuditPrompt({question:"",primaryResponse:"answer"}),/obrigatórias/);
});
