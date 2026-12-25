import { json, getUser, sameOrigin } from "../../_auth.js";
import { selfCheck } from "../../_jarvis-cognitive.js";
export async function onRequestPost({request,env}) {
  if(!sameOrigin(request))return json({error:"origin_not_allowed"},403);
  if(!await getUser(request,env))return json({error:"not_authenticated"},401);
  let input;try{input=await request.json();}catch{return json({error:"invalid_json"},400);}
  return json(selfCheck(input||{}));
}
