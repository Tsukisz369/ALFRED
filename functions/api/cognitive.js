import { json, sameOrigin, getUser, rateLimit } from "../_auth.js";
import { classifyIntent, classifyCognitiveProfile, extractMissingSlots } from "../_cognitive-engine.js";
const allowedSlots=new Set(["date","time","value","file","repository","url"]);
function safeSlots(value){if(!value||typeof value!=="object"||Array.isArray(value))return {};return Object.fromEntries(Object.entries(value).filter(([key,val])=>allowedSlots.has(key)&&typeof val==="string").slice(0,10).map(([key,val])=>[key,String(val).slice(0,300)]));}
const clean=(value,max=12000)=>String(value??"").trim().slice(0,max);
export async function onRequestPost({request,env}){
 if(!sameOrigin(request))return json({error:"Origem não permitida."},403);
 const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
 const limit=await rateLimit(request,env,"cognitive-classify:"+user.id,30,60);if (!limit.ok) return json({error:"Muitas solicitações ao motor cognitivo."}, 429, limit.headers);
 let body;try{body=await request.json();}catch{return json({error:"JSON inválido."},400);}
 if(clean(body.action,30)!=="classify")return json({error:"Ação não disponível."},404);
 const text=clean(body.text);if(!text)return json({error:"Informe um texto."},400);
 try{
  const result=await classifyIntent(env.DB,user.id,text);
  const profile=classifyCognitiveProfile(text,body.profile,{allowStrictNlu:body.allowStrictNlu===true});
  const required=Array.isArray(result.slots)?result.slots.filter(slot=>allowedSlots.has(slot)):[];
  const extracted=extractMissingSlots(required,result.entities||{},safeSlots(body.knownSlots));
  return json({result:{...result,...extracted},profile});
 }catch(error){return json({error:"Falha ao classificar a solicitação.",detail:String(error.message||error).slice(0,200)},500);}
}
