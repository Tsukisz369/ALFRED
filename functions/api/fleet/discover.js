import { json } from "../../_auth.js";
import { registerAsset } from "../../_fleet-hal.js";
import { synthesizeDiscoveryCandidate } from "../../_fleet-discovery.js";
import { requireFleetUser, readJson } from "./_shared.js";
export async function onRequestPost(context) {
  const auth=await requireFleetUser(context); if(auth.response)return auth.response;
  const body=await readJson(context.request); if(body.error)return json({error:body.error},body.error==="payload_too_large"?413:400);
  const input=body.value||{};
  // Server-generated identity prevents a discovery request from overwriting an existing asset.
  const candidate=synthesizeDiscoveryCandidate({sourceType:input.sourceType,target:input.target,id:"DISC-"+crypto.randomUUID()});
  if(!candidate.ok)return json({error:candidate.code,details:candidate.errors||undefined},candidate.status||422);
  if(candidate.statusLabel==="not_configured")return json(candidate,202);
  const collision=await context.env.DB.prepare("SELECT id FROM fleet_assets WHERE id=?").bind(candidate.manifest.id).first();
  if(collision)return json({error:"candidate_id_conflict"},409);
  const registered=await registerAsset(context.env.DB,auth.user.id,candidate.manifest,{mode:"simulate",status:"pending_approval"});
  if(!registered.ok)return json({error:"candidate_registration_failed",details:registered.errors||[]},registered.status||409);
  const id=crypto.randomUUID();
  await context.env.DB.prepare("INSERT INTO fleet_discovery_quarantine (id,owner_user_id,asset_id,source_type,review_status,candidate_json,created_at) VALUES (?,?,?,?,?,?,?)")
    .bind(id,auth.user.id,candidate.manifest.id,input.sourceType,"pending_approval",JSON.stringify(candidate.manifest),new Date().toISOString()).run();
  return json({discoveryId:id,assetId:candidate.manifest.id,status:"pending_approval",review:"needs_limit_review",mode:"simulate",manifest:candidate.manifest,stateEtag:registered.stateEtag,safeFallbackState:registered.safeFallbackState},202);
}
