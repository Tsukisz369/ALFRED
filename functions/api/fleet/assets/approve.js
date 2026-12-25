import { json } from "../../../_auth.js";
import { requireFleetUser, readJson, loadOwnedAsset } from "../_shared.js";
export async function onRequestPost(context) {
  const auth=await requireFleetUser(context); if(auth.response)return auth.response;
  const body=await readJson(context.request); if(body.error)return json({error:body.error},400);
  const {assetId,confirmation}=body.value||{};
  if(typeof assetId!=="string"||confirmation!==assetId)return json({error:"explicit_asset_confirmation_required"},400);
  const asset=await loadOwnedAsset(context.env.DB,assetId,auth.user.id);
  if(!asset)return json({error:"asset_not_found"},404);
  if(asset.status!=="pending_approval")return json({error:"asset_not_pending_approval"},409);
  const result=await context.env.DB.prepare("UPDATE fleet_assets SET status='active',mode='simulate',updated_at=? WHERE id=? AND owner_user_id=? AND status='pending_approval'")
    .bind(new Date().toISOString(),assetId,auth.user.id).run();
  if(!result.meta?.changes)return json({error:"approval_conflict"},409);
  await context.env.DB.prepare("UPDATE fleet_discovery_quarantine SET review_status='approved',approved_at=? WHERE asset_id=? AND owner_user_id=? AND review_status='pending_approval'")
    .bind(new Date().toISOString(),assetId,auth.user.id).run();
  return json({assetId,status:"active",mode:"simulate",liveActuation:false,approval:"recorded"});
}
