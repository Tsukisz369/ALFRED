import { json } from "../../../_auth.js";
import { registerAsset } from "../../../_fleet-hal.js";
import { requireFleetUser, readJson, loadOwnedAsset } from "../_shared.js";
export async function onRequestPost(context) {
  const auth=await requireFleetUser(context); if(auth.response)return auth.response;
  const body=await readJson(context.request); if(body.error)return json({error:body.error},400);
  const {assetId,confirmation}=body.value||{};
  if(typeof assetId!=="string"||confirmation!==assetId)return json({error:"explicit_asset_confirmation_required"},400);
  const asset=await loadOwnedAsset(context.env.DB,assetId,auth.user.id);
  if(!asset)return json({error:"asset_not_found"},404);
  if(asset.status!=="pending_approval")return json({error:"asset_not_pending_approval"},409);
  const quarantine=await context.env.DB.prepare("SELECT id FROM fleet_discovery_quarantine WHERE asset_id=? AND owner_user_id=? AND review_status='pending_approval' ORDER BY created_at DESC LIMIT 1").bind(assetId,auth.user.id).first();
  if(!quarantine)return json({error:"quarantine_record_not_found"},409);
  let manifest;try{manifest=JSON.parse(asset.manifest_json);}catch{return json({error:"manifest_corrupt"},422);}
  // Rotate the undisclosed quarantine token and issue a fresh one-time token only after approval.
  const promoted=await registerAsset(context.env.DB,auth.user.id,manifest,{status:"active",mode:"simulate"});
  if(!promoted.ok)return json({error:"approval_conflict",details:promoted.errors||[]},promoted.status||409);
  await context.env.DB.prepare("UPDATE fleet_discovery_quarantine SET review_status='approved',approved_at=? WHERE id=? AND owner_user_id=? AND review_status='pending_approval'")
    .bind(new Date().toISOString(),quarantine.id,auth.user.id).run();
  return json({assetId,status:"active",mode:"simulate",liveActuation:false,approval:"recorded",sessionToken:promoted.sessionToken,state_etag:promoted.stateEtag,safeFallbackState:promoted.safeFallbackState});
}
