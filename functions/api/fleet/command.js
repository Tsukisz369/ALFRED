import { json } from "../../_auth.js";
import { authenticateAsset } from "../../_fleet-hal.js";
import { validateCommand, recordCommandResult, getLockdown } from "../../_command-bus.js";
import { requireFleetUser, readJson, errorResponse } from "./_shared.js";
export async function onRequestPost(context){
 const auth=await requireFleetUser(context);if(auth.response)return auth.response;
 const body=await readJson(context.request);if(body.error)return json({error:body.error},400);
 const envelope=body.value?.envelope||body.value;const asset=await authenticateAsset(context.env.DB,context.request,envelope?.assetId);
 if(!asset||asset.owner_user_id!==auth.user.id)return json({error:"asset_session_invalid"},401);
 const confirmed=body.value?.confirmed===true&&body.value?.confirmationText===envelope.commandId;
 const result=await validateCommand({db:context.env.DB,asset,envelope,sessionToken:context.request.headers.get("X-Fleet-Session"),allowConfirmation:confirmed,lockdown:await getLockdown(context.env.DB)});
 if(!result.ok)return errorResponse(result);
 await recordCommandResult(context.env.DB,envelope,"simulated","physical_adapter_not_configured");
 return json({status:"simulated",executed:false,mode:"simulate",reason:"physical_adapter_not_configured",commandId:envelope.commandId,confirmedRisk:confirmed?result.riskLevel:null,stateEtag:asset.state_etag});
}
