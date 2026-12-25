import { json } from "../../_auth.js";
import { activateGlobalLockdown, releaseGlobalLockdown } from "../../_failsafe.js";
import { requireFleetUser, readJson } from "./_shared.js";
export async function onRequestPost(context){
 const auth=await requireFleetUser(context);if(auth.response)return auth.response;
 const body=await readJson(context.request);if(body.error)return json({error:body.error},400);
 if(body.value?.release===true){
  if(body.value?.confirmation!=="RELEASE_GLOBAL_LOCKDOWN")return json({error:"release_confirmation_required"},400);
  return json({...await releaseGlobalLockdown(context.env.DB,auth.user.id),liveCommandsBlocked:false});
 }
 return json({...await activateGlobalLockdown(context.env.DB,auth.user.id),liveCommandsBlocked:true});
}
