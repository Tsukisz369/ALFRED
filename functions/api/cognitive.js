import { json, sameOrigin, getUser, rateLimit } from "../_auth.js";
import { classifyIntent, classifyCognitiveProfile, extractMissingSlots, scoreBandit } from "../_cognitive-engine.js";
const allowedSlots=new Set(["date","time","value","file","repository","url"]);
function safeSlots(value){if(!value||typeof value!=="object"||Array.isArray(value))return {};return Object.fromEntries(Object.entries(value).filter(([key,val])=>allowedSlots.has(key)&&typeof val==="string").slice(0,10).map(([key,val])=>[key,String(val).slice(0,300)]));}
const clean=(value,max=200)=>String(value??"").trim().slice(0,max);
export async function onRequestGet({request,env}) {
  const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
  const limit=await rateLimit(request,env,"cognitive-read:"+user.id,30,60);if(!limit.ok)return json({error:"Muitas consultas ao motor cognitivo."},429);
  const url=new URL(request.url);
  try{
    if(url.searchParams.get("metrics")==="1"){
      const [intentCount,exampleCount,traceRows,eventRows]=await Promise.all([
        env.DB.prepare("SELECT COUNT(*) AS count FROM alfred_intents WHERE user_id=? AND enabled=1").bind(user.id).first(),
        env.DB.prepare("SELECT COUNT(*) AS count FROM alfred_intent_examples WHERE user_id=?").bind(user.id).first(),
        env.DB.prepare("SELECT task_type,model_id,provider,COUNT(*) AS samples,AVG(latency_ms) AS avg_latency_ms,SUM(CASE WHEN success=1 THEN 1 ELSE 0 END) AS successes FROM alfred_learning_traces WHERE created_at>=datetime('now','-30 days') GROUP BY task_type,model_id,provider ORDER BY samples DESC LIMIT 100").all(),
        env.DB.prepare("SELECT event_type,COUNT(*) AS count FROM alfred_events WHERE user_id=? AND created_at>=datetime('now','-30 days') GROUP BY event_type ORDER BY count DESC LIMIT 30").bind(user.id).all()
      ]);
      return json({metrics:{trainedIntents:intentCount?.count||0,trainingExamples:exampleCount?.count||0,modelPerformance:scoreBandit(traceRows.results||[]),events:eventRows.results||[],windowDays:30}});
    }
    const rows=await env.DB.prepare("SELECT i.id,i.name,i.description,i.response_text,i.slots_json,i.enabled,i.updated_at,COUNT(e.id) AS examples FROM alfred_intents i LEFT JOIN alfred_intent_examples e ON e.intent_id=i.id AND e.user_id=i.user_id WHERE i.user_id=? GROUP BY i.id ORDER BY i.updated_at DESC LIMIT 100").bind(user.id).all();
    return json({intents:(rows.results||[]).map(row=>({...row,slots:JSON.parse(row.slots_json||"[]")}))});
  }catch(error){return json({error:"Não foi possível consultar o motor cognitivo.",detail:String(error.message||error).slice(0,200)},500);}
}
export async function onRequestPost({request,env}) {
  if(!sameOrigin(request))return json({error:"Origem não permitida."},403);
  const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
  const limit=await rateLimit(request,env,"cognitive-write:"+user.id,30,60);if(!limit.ok)return json({error:"Limite de treinamento atingido."},429);
  let body;try{body=await request.json();}catch{return json({error:"JSON inválido."},400);}
  const action=clean(body.action,30);
  try{
    if(action==="classify"){
      const text=clean(body.text,12000);if(!text)return json({error:"Informe um texto."},400);
      const result=await classifyIntent(env.DB,user.id,text);
      const profile=classifyCognitiveProfile(text,body.profile);
      const required=Array.isArray(result.slots)?result.slots.filter(slot=>allowedSlots.has(slot)): [];
      const extracted=extractMissingSlots(required,result.entities||{},safeSlots(body.knownSlots));
      return json({result:{...result,...extracted},profile});
    }
    if(action==="train"){
      const name=clean(body.name,80).toLowerCase().replace(/[^a-z0-9_-]/g,"_");
      const description=clean(body.description,500),response=clean(body.response,2000);
      const phrases=Array.isArray(body.examples)?[...new Set(body.examples.map(x=>clean(x,300)).filter(x=>x.length>=3))].slice(0,40):[];
      const slots=Array.isArray(body.slots)?[...new Set(body.slots.filter(x=>allowedSlots.has(x)))]:[];
      if(!/^[a-z0-9_-]{2,80}$/.test(name)||phrases.length<2)return json({error:"Informe um identificador válido e pelo menos duas frases de treinamento."},400);
      const now=new Date().toISOString(),id=crypto.randomUUID();
      await env.DB.prepare(`INSERT INTO alfred_intents(id,user_id,name,description,response_text,slots_json,synonyms_json,enabled,created_at,updated_at)
        VALUES(?,?,?,?,?,?,'[]',1,?,?) ON CONFLICT(user_id,name) DO UPDATE SET description=excluded.description,response_text=excluded.response_text,slots_json=excluded.slots_json,enabled=1,updated_at=excluded.updated_at`)
        .bind(id,user.id,name,description,response,JSON.stringify(slots),now,now).run();
      const intent=await env.DB.prepare("SELECT id FROM alfred_intents WHERE user_id=? AND name=?").bind(user.id,name).first();
      for(const phrase of phrases)await env.DB.prepare("INSERT OR IGNORE INTO alfred_intent_examples(id,intent_id,user_id,phrase,created_at) VALUES(?,?,?,?,?)").bind(crypto.randomUUID(),intent.id,user.id,phrase,now).run();
      return json({ok:true,intent:{id:intent.id,name,examples:phrases.length}});
    }
    if(action==="dialogue"){
      const session=clean(body.session,100),intentId=clean(body.intentId,80);
      if(!session||!intentId)return json({error:"Sessão e intenção são obrigatórias."},400);
      const intent=await env.DB.prepare("SELECT id,slots_json FROM alfred_intents WHERE id=? AND user_id=?").bind(intentId,user.id).first();
      if(!intent)return json({error:"Intenção não encontrada."},404);
      const existing=await env.DB.prepare("SELECT slots_json FROM alfred_dialogue_states WHERE user_id=? AND session_key=?").bind(user.id,session).first();
      const merged={...safeSlots(JSON.parse(existing?.slots_json||"{}")),...safeSlots(body.slots)};
      const extracted=extractMissingSlots(JSON.parse(intent.slots_json||"[]"),body.entities||{},merged);
      const now=new Date().toISOString();
      await env.DB.prepare(`INSERT INTO alfred_dialogue_states(user_id,session_key,intent_id,slots_json,missing_slots_json,state,updated_at)
        VALUES(?,?,?,?,?,?,?) ON CONFLICT(user_id,session_key) DO UPDATE SET intent_id=excluded.intent_id,slots_json=excluded.slots_json,missing_slots_json=excluded.missing_slots_json,state=excluded.state,updated_at=excluded.updated_at`)
        .bind(user.id,session,intent.id,JSON.stringify(extracted.slots),JSON.stringify(extracted.missing),extracted.missing.length?"collecting":"ready",now).run();
      return json({ok:true,slots:extracted.slots,missing:extracted.missing,state:extracted.missing.length?"collecting":"ready"});
    }
    if(action==="delete"){
      const id=clean(body.id,80);if(!id)return json({error:"ID obrigatório."},400);
      await env.DB.prepare("DELETE FROM alfred_intents WHERE id=? AND user_id=?").bind(id,user.id).run();
      return json({ok:true});
    }
    return json({error:"Ação desconhecida."},400);
  }catch(error){return json({error:"Falha no motor cognitivo.",detail:String(error.message||error).slice(0,240)},500);}
}
