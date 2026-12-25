import { json, getUser, sameOrigin } from "../../_auth.js";
import { JARVIS_MODULES } from "../../_jarvis-cognitive.js";
export async function onRequestGet({request,env}) {
  if(!sameOrigin(request))return json({error:"origin_not_allowed"},403);
  if(!await getUser(request,env))return json({error:"not_authenticated"},401);
  return json({modules:JARVIS_MODULES,executionMode:"cloud_contracts_with_safe_fallbacks",physicalActuation:false});
}
