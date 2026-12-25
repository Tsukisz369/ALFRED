import { json } from "../../_auth.js";
import { authenticateAsset } from "../../_fleet-hal.js";
import { planProtocol } from "../../_protocol-engine.js";
import { getLockdown } from "../../_command-bus.js";
import { requireFleetUser, readJson, errorResponse } from "./_shared.js";
export async function onRequestPost(context){
 const auth=await requireFleetUser(context);if(auth.response)return auth.response;
 const body=await readJson(context.request);if(body.error)return json({error:body.error},400);
 const steps=body.value?.steps;if(!Array.isArray(steps))return json({error:"steps_required"},400);
 const assets=[];const sessions={};
 for(const step of steps){
  const id=step?.envelope?.assetId;const token=String(step?.sessionToken||"");
  const request=new Request(context.request.url,{headers:{"X-Fleet-Session":token}});
  const asset=await authenticateAsset(context.env.DB,request,id);
  if(!asset||asset.owner_user_id!==auth.user.id)return json({error:"asset_session_invalid",assetId:id},401);
  assets.push(asset);sessions[id]=token;
 }
 const result=await planProtocol({db:context.env.DB,assets,steps,sessions,dryRun:body.value?.dryRun!==false,execution:body.value?.execution||"sequential",lockdown:await getLockdown(context.env.DB)});
 return result.ok?json(result):errorResponse(result);
}
