import { validateCommand } from "./_command-bus.js";
export const PROTOCOLS=Object.freeze({
 diagnostics_full:{execution:"sequential",steps:[{action:"diagnostics",riskLevel:"low",params:{}}]},
 stealth:{execution:"sequential",steps:[{action:"stealth",riskLevel:"medium",params:{}}]},
 perimeter_lockdown:{execution:"parallel",steps:[{action:"secure_perimeter",riskLevel:"high",params:{}}]},
 house_party_deploy:{execution:"sequential",steps:[{action:"ambient_mode",riskLevel:"medium",params:{}}]},
});
export async function planProtocol({db,assets,steps,sessions,dryRun=true,lockdown=false,execution="sequential"}) {
 if(!Array.isArray(steps)||!steps.length||steps.length>32)return{ok:false,status:400,code:"invalid_protocol_steps"};
 if(!["sequential","parallel"].includes(execution))return{ok:false,status:400,code:"invalid_execution_mode"};
 const validate=async step=>{const asset=assets.find(item=>item.id===step.envelope?.assetId);const check=await validateCommand({db,asset,envelope:step.envelope,sessionToken:sessions[step.envelope?.assetId],consumeNonce:false,lockdown});return{assetId:step.envelope?.assetId,action:step.envelope?.action,valid:check.ok,code:check.code||null,risk:check.risk||null,riskLevel:step.envelope?.riskLevel};};
 const validated=execution==="parallel"?await Promise.all(steps.map(validate)):[]; 
 if(execution==="sequential"){for(const step of steps){const result=await validate(step);validated.push(result);if(!result.valid)return{ok:false,status:result.code==="needs_confirmation"?202:400,code:result.code,dryRun,execution,validated,aborted:true,rollback:{applied:0,attempted:0,status:"not_required"}};}}
 const failed=validated.find(item=>!item.valid);
 if(failed)return{ok:false,status:failed.code==="needs_confirmation"?202:400,code:failed.code,dryRun,execution,validated,aborted:true,rollback:{applied:0,attempted:0,status:"not_required"}};
 if(dryRun)return{ok:true,status:"validated",dryRun:true,execution:"not_configured",planExecution:execution,validated,rollback:{applied:0,attempted:0,status:"not_required"}};
 return{ok:true,status:"not_configured",dryRun:false,execution:"simulate",planExecution:execution,validated,rollback:{applied:0,attempted:0,status:"not_required"},reason:"No physical protocol adapter is configured."};
}
export function resolveProtocol(name){return PROTOCOLS[name]||null;}
