import { json, getUser, sameOrigin } from "../../_auth.js";
import { buildBriefing } from "../../_jarvis-cognitive.js";
export async function onRequestGet({request,env}) {
  if(!sameOrigin(request))return json({error:"origin_not_allowed"},403);
  const user=await getUser(request,env);if(!user)return json({error:"not_authenticated"},401);
  const url=new URL(request.url);const locale=url.searchParams.get("locale")||"pt-BR";const hour=Number(url.searchParams.get("hour")||new Date().getUTCHours());
  const briefing=buildBriefing({locale,hour,now:new Date().toISOString()});
  if(!env.DB)return json({...briefing,storage:"not_configured"});
  try{await env.DB.prepare("INSERT INTO jarvis_briefings (id,user_id,briefing_json,generated_at) VALUES (?,?,?,?)").bind(crypto.randomUUID(),user.id,JSON.stringify(briefing),briefing.generatedAt).run();return json({...briefing,storage:"d1"});}
  catch{return json({...briefing,storage:"not_configured"});}
}
