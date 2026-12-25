import { json, sameOrigin } from "../../_auth.js";
import { authenticateAsset, createEtag } from "../../_fleet-hal.js";
import { evaluateTelemetry } from "../../_failsafe.js";
import { readJson } from "./_shared.js";
export async function onRequestPost(context){
 if(!sameOrigin(context.request))return json({error:"origin_not_allowed"},403);
 if(!context.env.DB)return json({error:"fleet_storage_unavailable"},503);
 const body=await readJson(context.request);if(body.error)return json({error:body.error},400);
 const assetId=String(body.value?.assetId||"");const asset=await authenticateAsset(context.env.DB,context.request,assetId);
 if(!asset)return json({error:"asset_session_invalid"},401);
 const telemetry=body.value?.telemetry;
 if(!telemetry||typeof telemetry!=="object"||Array.isArray(telemetry)||Object.keys(telemetry).length>128)return json({error:"invalid_telemetry"},422);
 const evaluation=evaluateTelemetry(telemetry);let state={};try{state=JSON.parse(asset.state_json||"{}");}catch{}
 state.telemetry=telemetry;state.lastHeartbeat=new Date().toISOString();state.safeMode=evaluation.safeMode;state.safeModeReasons=evaluation.reasons;
 const etag=await createEtag(state);
 await context.env.DB.prepare("UPDATE fleet_assets SET state_json=?,state_etag=?,mode=CASE WHEN ?=1 THEN 'simulate' ELSE mode END,updated_at=? WHERE id=?").bind(JSON.stringify(state),etag,evaluation.safeMode?1:0,new Date().toISOString(),assetId).run();
 return json({accepted:true,safeMode:evaluation.safeMode,reasons:evaluation.reasons,state_etag:etag});
}
