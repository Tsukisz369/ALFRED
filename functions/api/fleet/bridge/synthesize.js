import { json } from "../../../_auth.js";
import { synthesizeBridge } from "../../../_bridge-synthesizer.js";
import { requireFleetUser, readJson, loadOwnedAsset } from "../_shared.js";
export async function onRequestPost(context) {
  const auth=await requireFleetUser(context); if(auth.response)return auth.response;
  const body=await readJson(context.request); if(body.error)return json({error:body.error},400);
  const {assetId,targetPlatform,transport}=body.value||{};
  const asset=await loadOwnedAsset(context.env.DB,assetId,auth.user.id);
  if(!asset)return json({error:"asset_not_found"},404);
  let manifest;try{manifest=JSON.parse(asset.manifest_json);}catch{return json({error:"manifest_corrupt"},500);}
  const result=await synthesizeBridge({assetId,manifest,targetPlatform,transport});
  if(!result.ok)return json({error:result.code},result.status);
  return json(result,200);
}
