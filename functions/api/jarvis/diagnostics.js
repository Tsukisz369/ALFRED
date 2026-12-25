import { json, getUser, sameOrigin } from "../../_auth.js";
import { diagnoseSystem } from "../../_jarvis-cognitive.js";
export async function onRequestPost({request,env}) {
  if(!sameOrigin(request))return json({error:"origin_not_allowed"},403);
  const user=await getUser(request,env);if(!user)return json({error:"not_authenticated"},401);
  let input;try{input=await request.json();}catch{return json({error:"invalid_json"},400);}
  const result=diagnoseSystem(input||{});
  if(env.DB){try{await env.DB.prepare("INSERT INTO jarvis_diagnostics (id,user_id,subject,result_json,created_at) VALUES (?,?,?,?,?)").bind(crypto.randomUUID(),user.id,result.subject,JSON.stringify(result),new Date().toISOString()).run();}catch{}}
  return json({...result,storage:env.DB?"best_effort_d1":"not_configured"});
}
