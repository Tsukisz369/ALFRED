import test from "node:test";
import assert from "node:assert/strict";
import { extractDurableFact, deduplicateFacts } from "../functions/_episodic-memory.js";

test("episodic memory extracts durable preferences and decisions only", () => {
  assert.equal(extractDurableFact("Oi, tudo bem?"), null);
  assert.equal(extractDurableFact("Prefiro que o projeto use apenas serviços gratuitos e permaneça em nuvem." )?.category, "preference");
  assert.equal(extractDurableFact("Decidi seguir com a arquitetura Cloudflare Pages e D1 para o projeto." )?.category, "decision");
});

test("episodic facts are deduplicated without changing source order", () => {
  const rows = [{fact:"Prefiro respostas diretas."},{fact:"Prefiro respostas diretas!"},{fact:"Projeto ativo no Cloudflare."}];
  assert.deepEqual(deduplicateFacts(rows).map(x=>x.fact), ["Prefiro respostas diretas.","Projeto ativo no Cloudflare."]);
});
