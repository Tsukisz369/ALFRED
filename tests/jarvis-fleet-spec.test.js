import test from "node:test";
import assert from "node:assert/strict";
import { validateDiscoveryTarget, synthesizeDiscoveryCandidate } from "../functions/_fleet-discovery.js";
import { synthesizeBridge } from "../functions/_bridge-synthesizer.js";
import { buildBriefing, diagnoseSystem, selfCheck, simulateFeasibility, wellbeingTriage, storageChoiceContract, integrationStatus, timelineDossier, JARVIS_MODULES } from "../functions/_jarvis-cognitive.js";
import { validateManifest } from "../functions/_fleet-hal.js";

const manifest={id:"TEST-ASSET-01",name:"Test asset",class:"station",protocolVersion:"1.0.0",capabilities:[{name:"set_level",riskLevel:"low",parameters:{level:{type:"number",min:0,max:10}}}],sensors:[]};
test("discovery validates public HTTPS targets and blocks private/internal targets",()=>{
 assert.equal(validateDiscoveryTarget("manifest_url","https://example.com/manifest.json").ok,true);
 for(const target of ["http://example.com/a","https://localhost/a","https://127.0.0.1/a","https://10.0.0.1/a","https://router.local/a","file:///etc/passwd"])assert.equal(validateDiscoveryTarget("manifest_url",target).ok,false);
});
test("OpenAPI discovery derives a bounded candidate and never promotes it",()=>{
 const result=synthesizeDiscoveryCandidate({sourceType:"openapi",id:"DISCOVERY-01",target:{info:{title:"Lab"},paths:{"/status":{get:{operationId:"read_status"}},"/move":{post:{operationId:"move"}}}}});
 assert.equal(result.ok,true);assert.equal(result.statusLabel,"pending_approval");assert.equal(result.mode,"simulate");assert.equal(validateManifest(result.manifest).ok,true);
});
test("external manifest URL is safe not_configured rather than fetched without pinned egress",()=>{
 const result=synthesizeDiscoveryCandidate({sourceType:"manifest_url",target:"https://example.com/manifest.json"});
 assert.equal(result.statusLabel,"not_configured");assert.equal(result.code,"external_fetch_disabled");
});
test("bridge synthesis supports each platform and returns reproducible checksum",async()=>{
 for(const targetPlatform of ["esp32_arduino","micropython","linux_python","ros2_python","home_assistant_yaml"]){
  const result=await synthesizeBridge({assetId:manifest.id,manifest,targetPlatform,transport:"https"});
  assert.equal(result.ok,true);assert.equal(result.otaReady,false);assert.match(result.checksumSha256,/^[a-f0-9]{64}$/);assert.ok(result.code.includes("REPLACE_WITH_ONE_TIME_SESSION_TOKEN")||targetPlatform==="home_assistant_yaml");
 }
});
test("bridge rejects unsupported platform and transport",async()=>{
 assert.equal((await synthesizeBridge({assetId:manifest.id,manifest,targetPlatform:"unknown",transport:"https"})).ok,false);
 assert.equal((await synthesizeBridge({assetId:manifest.id,manifest,targetPlatform:"linux_python",transport:"raw_tcp"})).ok,false);
});
test("briefing localizes greetings and reports external data as not configured",()=>{
 assert.equal(buildBriefing({locale:"pt-BR",hour:8}).greeting,"Bom dia");
 assert.equal(buildBriefing({locale:"en",hour:19}).greeting,"Good evening");
 assert.equal(buildBriefing({locale:"es",hour:13}).greeting,"Buenas tardes");
 assert.equal(buildBriefing().weather.status,"não configurado");
});
test("diagnostics produces evidence-based findings without claiming certainty",()=>{
 const result=diagnoseSystem({subject:"api",logs:[{message:"HTTP 500 uncaught exception"}]});
 assert.equal(result.findings[0].type,"runtime_error");assert.equal(result.clinicalDiagnosis,false);
});
test("self-check distinguishes configured and missing integrations",()=>{
 const result=selfCheck({providers:[{name:"BYOK",configured:false},{name:"CF",configured:true,healthy:true}]});
 assert.equal(result.checks[0].status,"not_configured");assert.equal(result.checks[1].status,"healthy");
});
test("predictive simulation reports blockers and never actuates",()=>{
 const result=simulateFeasibility({steps:["launch"],constraints:{physicalHardwareRequired:true,hardwareConfigured:false}});
 assert.equal(result.feasible,false);assert.equal(result.actuation,false);assert.ok(result.issues.includes("hardware_not_configured"));
});
test("wellbeing triage flags urgent symptoms but does not diagnose",()=>{
 const result=wellbeingTriage({symptoms:"falta de ar intensa"});assert.ok(result.flags.includes("urgent_symptoms_seek_emergency_care"));assert.equal(result.diagnosis,false);
});
test("hybrid storage requires an explicit choice and has no implicit sync",()=>{
 const result=storageChoiceContract("project");assert.equal(result.default,null);assert.equal(result.no_implicit_sync,true);
});
test("optional external services stay not_configured without provider credentials",()=>{
 assert.equal(integrationStatus(false).status,"not_configured");
});
test("OSINT timeline preserves source provenance and chronological order",()=>{
 const result=timelineDossier([{date:"2026-02-01",claim:"B",sourceUrl:"https://example.org/b"},{date:"2025-01-01",claim:"A",verified:true}]);
 assert.equal(result[0].claim,"A");assert.equal(result[1].sourceUrl,"https://example.org/b");
});
test("module registry explicitly reports bounded capabilities",()=>{
 assert.equal(JARVIS_MODULES.length,15);assert.ok(JARVIS_MODULES.some(m=>m.id==="osint_timeline"));
});
