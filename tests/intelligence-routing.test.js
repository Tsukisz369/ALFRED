import test from "node:test";
import assert from "node:assert/strict";
import { classifyIntelligenceRoute, selectIntelligentHistory } from "../functions/_intelligence-router.js";
test("fast path handles greetings and simple transformations", () => {
 assert.equal(classifyIntelligenceRoute("Olá!").route, "fast");
 assert.equal(classifyIntelligenceRoute("Traduza esta frase para inglês").route, "fast");
 assert.equal(classifyIntelligenceRoute("Resuma este parágrafo curto").route, "fast");
});
test("deep path handles code, research, architecture and analysis", () => {
 for (const prompt of ["Implemente uma API em TypeScript com testes","Analise a historiografia do cangaço e compare interpretações","Projete a arquitetura de um sistema distribuído","Calcule e demonstre a solução passo a passo"]) assert.equal(classifyIntelligenceRoute(prompt).route,"deep",prompt);
});
test("history window bounds old context and preserves latest user request", () => {
 const messages=Array.from({length:50},(_,i)=>({role:i%2?"assistant":"user",content:"message-"+i+"-"+"x".repeat(1000)}));
 const fast=selectIntelligentHistory(messages,"fast"),deep=selectIntelligentHistory(messages,"deep");
 assert.ok(fast.length<=8); assert.ok(deep.length<=18);
 assert.equal(fast.at(-1).content,messages.at(-1).content); assert.equal(deep.at(-1).content,messages.at(-1).content);
});