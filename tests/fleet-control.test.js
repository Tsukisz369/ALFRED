import test from "node:test";
import assert from "node:assert/strict";
import { validateManifest, canonicalJson, createEtag, simulatedProfileManifest } from "../functions/_fleet-hal.js";
import { signCommandEnvelope, verifyCommandSignature, validateCommand, checkCapabilityLimits } from "../functions/_command-bus.js";
import { evaluateTelemetry, activateGlobalLockdown, releaseGlobalLockdown } from "../functions/_failsafe.js";
import { planProtocol } from "../functions/_protocol-engine.js";

const SECRET = "test-session-secret";
const manifest = { id:"MARK-TEST-01", name:"Mark test", class:"suit", protocolVersion:"1.0.0", capabilities:[{name:"move",riskLevel:"low",parameters:{speed:{type:"number",min:0,max:10}}},{name:"diagnostics",riskLevel:"low",parameters:{}},{name:"launch",riskLevel:"critical",description:"Ativação de propulsão",parameters:{}}], sensors:[{name:"battery",unit:"percent"}] };
function fakeDb() {
  const nonces=new Set();const logs=[];let locked=false;
  return {
    logs,nonces,
    prepare(sql) {
      let values=[];
      const statement={
        bind(...args){values=args;return statement;},
        async run(){
          if(sql.includes("INSERT INTO fleet_nonces")){const key=values[0]+":"+values[1];if(nonces.has(key))throw new Error("UNIQUE constraint failed");nonces.add(key);return{success:true};}
          if(sql.includes("INSERT INTO fleet_command_log")){logs.push(values);return{success:true};}
          if(sql.includes("UPDATE fleet_control_state SET locked=0")){locked=false;return{success:true};}
          return{success:true};
        },
        async first(){if(sql.includes("fleet_control_state"))return{locked:locked?1:0};return null;}
      };
      return statement;
    },
    async batch(statements){for(const statement of statements)await statement.run();locked=true;return[];}
  };
}
async function envelope(overrides={}) {
  const value={commandId:"command-0001",assetId:manifest.id,action:"move",params:{speed:4},expectedEtag:"etag-1",nonce:"nonce-123456789",riskLevel:"low",expiresAt:Date.now()+60000,mode:"simulate",...overrides};
  value.signature=await signCommandEnvelope(value,SECRET);return value;
}
function asset(overrides={}){return{id:manifest.id,status:"active",state_json:"{}",manifest_json:JSON.stringify(manifest),state_etag:"etag-1",...overrides};}

test("HAL accepts valid manifest and rejects malformed manifest",()=>{
  assert.equal(validateManifest(manifest).ok,true);
  assert.equal(validateManifest({...manifest,class:"unknown"}).ok,false);
  assert.equal(validateManifest({...manifest,capabilities:[{name:"move",parameters:{speed:{min:10,max:1}}}]}).ok,false);
});
test("four built-in simulator profiles expose valid HAL manifests",()=>{
  for(const id of ["MARK-SIM-01","BATSUIT-SIM-01","CAVE-CORE-01","DRONE-RECON-01"])assert.equal(validateManifest(simulatedProfileManifest(id)).ok,true);
  assert.equal(simulatedProfileManifest("unknown"),null);
});
test("canonical state etags are deterministic",async()=>{
  assert.equal(canonicalJson({b:2,a:1}),canonicalJson({a:1,b:2}));
  assert.equal(await createEtag({b:2,a:1}),await createEtag({a:1,b:2}));
});
test("HMAC signature verifies and tampering is rejected",async()=>{
  const cmd=await envelope();assert.equal(await verifyCommandSignature(cmd,SECRET),true);
  assert.equal(await verifyCommandSignature({...cmd,params:{speed:5}},SECRET),false);
});
test("invalid HMAC is rejected with 401",async()=>{
  const result=await validateCommand({db:fakeDb(),asset:asset(),envelope:await envelope({signature:"0".repeat(64)}),sessionToken:SECRET});
  assert.equal(result.status,401);assert.equal(result.code,"invalid_signature");
});
test("duplicate nonce is rejected with 409 replay_detected",async()=>{
  const db=fakeDb();const cmd=await envelope();
  assert.equal((await validateCommand({db,asset:asset(),envelope:cmd,sessionToken:SECRET})).ok,true);
  const replay=await validateCommand({db,asset:asset(),envelope:cmd,sessionToken:SECRET});
  assert.equal(replay.status,409);assert.equal(replay.code,"replay_detected");
});
test("ETag mismatch returns 409 state_conflict",async()=>{
  const result=await validateCommand({db:fakeDb(),asset:asset(),envelope:await envelope({expectedEtag:"stale-etag"}),sessionToken:SECRET});
  assert.equal(result.status,409);assert.equal(result.code,"state_conflict");
});
test("expired command returns 410",async()=>{
  const result=await validateCommand({db:fakeDb(),asset:asset(),envelope:await envelope({expiresAt:Date.now()-1000}),sessionToken:SECRET});
  assert.equal(result.status,410);assert.equal(result.code,"command_expired");
});
test("HAL min/max violation returns 422",async()=>{
  const result=await validateCommand({db:fakeDb(),asset:asset(),envelope:await envelope({params:{speed:11}}),sessionToken:SECRET});
  assert.equal(result.status,422);assert.equal(result.code,"limit_exceeded");
  assert.equal(checkCapabilityLimits(manifest,"move",{speed:-1}).code,"limit_exceeded");
});
test("critical command requires explicit confirmation",async()=>{
  const result=await validateCommand({db:fakeDb(),asset:asset(),envelope:await envelope({action:"launch",params:{},riskLevel:"critical"}),sessionToken:SECRET});
  assert.equal(result.status,202);assert.equal(result.code,"needs_confirmation");assert.equal(result.risk.level,"critical");
});
test("critical action passes only through explicit confirmation gate",async()=>{
  const result=await validateCommand({db:fakeDb(),asset:asset(),envelope:await envelope({action:"launch",params:{},riskLevel:"critical"}),sessionToken:SECRET,allowConfirmation:true});
  assert.equal(result.ok,true);assert.equal(result.riskLevel,"critical");
});
test("pending approval assets cannot accept live commands",async()=>{
  const result=await validateCommand({db:fakeDb(),asset:asset({status:"pending_approval"}),envelope:await envelope({mode:"live"}),sessionToken:SECRET});
  assert.equal(result.status,403);assert.equal(result.code,"asset_quarantined");
});
test("watchdog activates safe mode on critical telemetry",()=>{
  assert.equal(evaluateTelemetry({battery:5,temperature:90,integrity:0.2}).safeMode,true);
});
test("sequential protocol dry-run validates signatures without actuation",async()=>{
  const db=fakeDb();const cmd=await envelope({action:"diagnostics",params:{}});
  const result=await planProtocol({db,assets:[asset()],steps:[{envelope:cmd}],sessions:{[manifest.id]:SECRET},dryRun:true});
  assert.equal(result.ok,true);assert.equal(result.dryRun,true);assert.equal(result.execution,"not_configured");
});
test("parallel protocol dry-run validates the full batch without consuming nonces",async()=>{
  const db=fakeDb();const first=await envelope({action:"diagnostics",params:{}});
  const second=await envelope({commandId:"command-0002",action:"diagnostics",params:{},nonce:"nonce-abcdef012345"});
  const result=await planProtocol({db,assets:[asset()],steps:[{envelope:first},{envelope:second}],sessions:{[manifest.id]:SECRET},dryRun:true,execution:"parallel"});
  assert.equal(result.ok,true);assert.equal(result.planExecution,"parallel");assert.equal(db.nonces.size,0);
});
test("killswitch blocks live commands until explicit release",async()=>{
  const db=fakeDb();await activateGlobalLockdown(db,"user-1");
  const blocked=await validateCommand({db,asset:asset(),envelope:await envelope({mode:"live"}),sessionToken:SECRET,lockdown:true});
  assert.equal(blocked.status,423);assert.equal(blocked.code,"global_lockdown");
  await releaseGlobalLockdown(db,"user-1");
  const released=await validateCommand({db,asset:asset(),envelope:await envelope({mode:"live",nonce:"nonce-333333333333"}),sessionToken:SECRET,lockdown:false});
  assert.equal(released.ok,true);
});
