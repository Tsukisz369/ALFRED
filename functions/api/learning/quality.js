import {json,getUser,rateLimit,sameOrigin} from "../../_auth.js";
const TASKS=new Set(["general","research","coding","reasoning","creative","translation"]);
export async function onRequestPost({request,env}){
 if(!sameOrigin(request))return json({error:"Origem não permitida."},403);
 const user=await getUser(request,env); if(!user)return json({error:"Não autenticado."},401);
 const rate=await rateLimit(request,env,"learning-quality:"+user.id,20,3600); if(!rate.ok)return json({error:"Limite atingido."},429);
 let b;try{b=await request.json()}catch{return json({error:"JSON inválido."},400)}
 const rawModel=String(b.model||"").trim().slice(0,120), provider=String(b.provider||"").trim().toLowerCase().slice(0,40);
 const aliases={"cloudflare-glm47":"cloudflare:cloudflare-glm47","cloudflare-gemma4":"cloudflare:cloudflare-gemma4","cloudflare-gptoss20b":"cloudflare:cloudflare-gptoss20b","cloudflare-granite4":"cloudflare:cloudflare-granite4","cloudflare-phonellm":"cloudflare:cloudflare-phonellm"};
 const model=provider==="cloudflare"?(aliases[rawModel]||rawModel):(provider?provider+":"+rawModel:rawModel);
 const task=TASKS.has(b.task_type)?b.task_type:"general";
 const rating=["like","dislike","correction"].includes(b.rating)?b.rating:null;
 if(!model||!rating)return json({error:"Modelo ou avaliação inválidos."},400);
 const col=rating==="like"?"positive_count":rating==="dislike"?"negative_count":"correction_count";
 await env.DB.prepare("INSERT INTO alfred_model_quality(model_id,task_type,updated_at) VALUES(?,?,?) ON CONFLICT(model_id,task_type) DO NOTHING").bind(model,task,new Date().toISOString()).run();
 await env.DB.prepare("INSERT INTO alfred_feedback(id,user_id,rating,model,context_label,correction,created_at) VALUES(?,?,?,?,?,?,?)")
  .bind(crypto.randomUUID(),user.id,rating,model,task,rating==="correction"?String(b.correction||"").slice(0,1200):null,new Date().toISOString()).run();
 await env.DB.prepare("UPDATE alfred_model_quality SET "+col+"="+col+"+1,updated_at=? WHERE model_id=? AND task_type=?").bind(new Date().toISOString(),model,task).run();
 const row=await env.DB.prepare("SELECT positive_count,negative_count,correction_count FROM alfred_model_quality WHERE model_id=? AND task_type=?").bind(model,task).first();
 const total=Number(row.positive_count)+Number(row.negative_count)+Number(row.correction_count);
 return json({ok:true,observations:total,eligible_for_routing:total>=5});
}
export async function onRequestGet({request,env}){
 const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
 const rows=await env.DB.prepare("SELECT model_id,task_type,positive_count,negative_count,correction_count,updated_at FROM alfred_model_quality WHERE positive_count+negative_count+correction_count>=5 ORDER BY updated_at DESC LIMIT 50").all();
 return json({signals:rows.results||[],minimum_observations:5,privacy:"aggregated_model_task_counts"});
}
