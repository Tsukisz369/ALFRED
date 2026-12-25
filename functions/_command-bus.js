import { canonicalJson } from "./_fleet-hal.js";
const RISKS = new Set(["low", "medium", "high", "critical"]);
const RISK_ORDER = { low: 0, medium: 1, high: 2, critical: 3 };
export function commandSigningPayload(envelope) { const { signature, ...unsigned } = envelope || {}; return canonicalJson(unsigned); }
export async function signCommandEnvelope(envelope, secret) {
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const signature=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(commandSigningPayload(envelope)));
  return [...new Uint8Array(signature)].map(byte=>byte.toString(16).padStart(2,"0")).join("");
}
export async function verifyCommandSignature(envelope,secret) {
  if(!envelope||typeof envelope.signature!=="string"||!/^[a-f0-9]{64}$/i.test(envelope.signature)||!secret)return false;
  try{const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);const sig=new Uint8Array(envelope.signature.match(/.{2}/g).map(x=>parseInt(x,16)));return crypto.subtle.verify("HMAC",key,sig,new TextEncoder().encode(commandSigningPayload(envelope)));}catch{return false;}
}
export function validateCommandShape(e) {
  if(!e||typeof e!=="object"||Array.isArray(e))return{ok:false,code:"invalid_envelope"};
  if(!/^[A-Za-z0-9-]{8,100}$/.test(String(e.commandId||""))||!e.assetId||!/^[a-z][a-z0-9_.-]{1,63}$/i.test(String(e.action||"")))return{ok:false,code:"invalid_envelope"};
  if(!e.params||typeof e.params!=="object"||Array.isArray(e.params))return{ok:false,code:"invalid_params"};
  if(!e.expectedEtag||typeof e.nonce!=="string"||e.nonce.length<12||e.nonce.length>128)return{ok:false,code:"invalid_envelope"};
  if(!RISKS.has(e.riskLevel)||!["simulate","live"].includes(e.mode))return{ok:false,code:"invalid_envelope"};
  const expires=typeof e.expiresAt==="number"?e.expiresAt:Date.parse(e.expiresAt);
  return Number.isFinite(expires)?{ok:true,expiresAt:expires}:{ok:false,code:"invalid_expiration"};
}
export function checkCapabilityLimits(manifest,action,params) {
  const capability=(manifest.capabilities||[]).find(item=>item.name===action);
  if(!capability)return{ok:false,code:"action_not_allowed"};
  for(const [key,value] of Object.entries(params||{})){
    const spec=capability.parameters?.[key];
    if(!spec)return{ok:false,code:"parameter_not_allowed",parameter:key};
    if(spec.type==="number"||spec.type==="integer"){
      if(!Number.isFinite(value)||(spec.type==="integer"&&!Number.isInteger(value)))return{ok:false,code:"parameter_type_invalid",parameter:key};
      if((spec.min!==undefined&&value<spec.min)||(spec.max!==undefined&&value>spec.max))return{ok:false,code:"limit_exceeded",parameter:key,min:spec.min??null,max:spec.max??null,value};
    }else if(spec.type==="boolean"&&typeof value!=="boolean")return{ok:false,code:"parameter_type_invalid",parameter:key};
    else if(spec.type==="string"&&(typeof value!=="string"||value.length>256))return{ok:false,code:"parameter_type_invalid",parameter:key};
  }
  return{ok:true,capability};
}
async function audit(db,e,status,reason){if(!db)return;await db.prepare("INSERT INTO fleet_command_log (command_id, asset_id, action, risk_level, status, reason, timestamp) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(String(e?.commandId||"unknown").slice(0,100),String(e?.assetId||"unknown").slice(0,80),String(e?.action||"unknown").slice(0,64),String(e?.riskLevel||"unknown"),status,String(reason||"").slice(0,500),new Date().toISOString()).run();}
export async function validateCommand({db,asset,envelope,sessionToken,now=Date.now(),consumeNonce=true,allowConfirmation=false,lockdown=false}) {
  const shape=validateCommandShape(envelope);if(!shape.ok)return{ok:false,status:400,code:shape.code};
  if(!await verifyCommandSignature(envelope,sessionToken)){await audit(db,envelope,"rejected","invalid_signature");return{ok:false,status:401,code:"invalid_signature"};}
  if(shape.expiresAt<=now){await audit(db,envelope,"expired","command_expired");return{ok:false,status:410,code:"command_expired"};}
  if(!asset||asset.id!==envelope.assetId){await audit(db,envelope,"rejected","asset_not_found");return{ok:false,status:404,code:"asset_not_found"};}
  if(asset.status==="pending_approval"&&envelope.mode==="live"){await audit(db,envelope,"blocked","asset_quarantined");return{ok:false,status:403,code:"asset_quarantined"};}
  if(lockdown&&envelope.mode==="live"){await audit(db,envelope,"blocked","global_lockdown");return{ok:false,status:423,code:"global_lockdown"};}
  let state={},manifest={};try{state=JSON.parse(asset.state_json||"{}");manifest=JSON.parse(asset.manifest_json||"{}");}catch{}
  if(envelope.expectedEtag!==asset.state_etag){await audit(db,envelope,"conflict","state_conflict");return{ok:false,status:409,code:"state_conflict",currentEtag:asset.state_etag};}
  if(state.safeMode&&!["diagnostics","return_home","safe_stop"].includes(envelope.action)){await audit(db,envelope,"blocked","safe_mode");return{ok:false,status:423,code:"safe_mode"};}
  const limits=checkCapabilityLimits(manifest,envelope.action,envelope.params);
  if(!limits.ok){await audit(db,envelope,"rejected",limits.code);return{ok:false,status:limits.code==="limit_exceeded"?422:403,...limits};}
  const declaredRisk=limits.capability.riskLevel||"medium";
  if(RISK_ORDER[envelope.riskLevel]<RISK_ORDER[declaredRisk]){await audit(db,envelope,"rejected","risk_level_mismatch");return{ok:false,status:422,code:"risk_level_mismatch",requiredRiskLevel:declaredRisk};}
  const effectiveRisk=RISK_ORDER[declaredRisk]>RISK_ORDER[envelope.riskLevel]?declaredRisk:envelope.riskLevel;
  if(["high","critical"].includes(effectiveRisk)&&!allowConfirmation){const risk={level:effectiveRisk,assetId:asset.id,action:envelope.action,parameters:envelope.params,mode:envelope.mode,effect:limits.capability.description||"Ação classificada como de alto impacto pelo manifesto do ativo."};await audit(db,envelope,"needs_confirmation",JSON.stringify(risk));return{ok:false,status:202,code:"needs_confirmation",risk};}
  if(consumeNonce){try{await db.prepare("INSERT INTO fleet_nonces (asset_id, nonce, command_id, created_at) VALUES (?, ?, ?, ?)").bind(asset.id,envelope.nonce,envelope.commandId,new Date(now).toISOString()).run();}catch(error){if(/unique|constraint/i.test(String(error?.message||error))){await audit(db,envelope,"rejected","replay_detected");return{ok:false,status:409,code:"replay_detected"};}await audit(db,envelope,"error","nonce_store_unavailable");return{ok:false,status:503,code:"nonce_store_unavailable"};}}
  return{ok:true,state,manifest,capability:limits.capability,riskLevel:effectiveRisk};
}
export async function recordCommandResult(db,e,status,reason){return audit(db,e,status,reason);}
export async function getLockdown(db){const row=await db.prepare("SELECT locked FROM fleet_control_state WHERE id=1").first();return row?.locked===1;}
