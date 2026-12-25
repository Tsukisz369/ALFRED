import { json, getUser, sameOrigin } from "../../_auth.js";
import { loadEpisodicFacts, storeEpisodicFact } from "../../_episodic-memory.js";
export async function onRequestGet({request,env}) {
  if(!sameOrigin(request))return json({error:"origin_not_allowed"},403);
  const user=await getUser(request,env);if(!user)return json({error:"not_authenticated"},401);
  if(!env.DB)return json({facts:[],status:"not_configured"});
  const result=await loadEpisodicFacts(env.DB,user.id);return json({facts:result.facts,status:"available"});
}
export async function onRequestPost({request,env}) {
  if(!sameOrigin(request))return json({error:"origin_not_allowed"},403);
  const user=await getUser(request,env);if(!user)return json({error:"not_authenticated"},401);
  let body;try{body=await request.json();}catch{return json({error:"invalid_json"},400);}
  const result=await storeEpisodicFact(env.DB,user.id,String(body?.message||"").slice(0,1200),body?.sourceMessageId||null);
  return json(result,result.stored?201:200);
}
