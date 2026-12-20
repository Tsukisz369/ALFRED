import { json, getUser, rateLimit, sameOrigin } from "../../_auth.js";

const BLOCKED = /\b(sa[uú]de|doen[cç]a|diagn[oó]stico|medicamento|rem[eé]dio|relig[iã]o|igreja|partido|elei[cç][aã]o|pol[ií]tica|sexualidade|orienta[cç][aã]o sexual|vida sexual|ra[cç]a|etnia|origem racial|processo criminal|antecedente criminal|senha|token|cpf|rg)\b/i;
const EXPLICIT = /^(?:lembre-se|lembre|guarde|registre|minha prefer[eê]ncia [eé]|eu prefiro|meu objetivo [eé]|meu projeto [eé]|decidi que)\s*[:,-]?\s*/i;
const STOP = new Set(["lembre-se","lembre","guarde","registre","minha","preferencia","eu","prefiro","meu","objetivo","projeto","decidi","que","para","com","uma","sobre","isso","esta","esse"]);
const norm = s => String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR").replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim();

export async function onRequestPost({request,env}) {
  if (!sameOrigin(request)) return json({error:"Origem não permitida."},403);
  const user=await getUser(request,env);
  if(!user) return json({error:"Não autenticado."},401);
  const limit=await rateLimit(request,env,"memory-auto-learn:"+user.id,20,3600);
  if(!limit.ok) return json({error:"Limite de aprendizagem atingido."},429);
  let body; try{body=await request.json()}catch{return json({error:"JSON inválido."},400)}
  const source=String(body.user_text||"").trim().slice(0,1200);
  if(!source || source.length>1200 || BLOCKED.test(source) || !EXPLICIT.test(source)) return json({ok:true,stored:false,reason:"not_explicit_or_sensitive"});
  const content=source.replace(EXPLICIT,"").trim().replace(/[.!?]+$/,"").slice(0,500);
  const words=norm(content).split(" ").filter(w=>w.length>2&&!STOP.has(w));
  if(content.length<12 || words.length<3 || /\b(?:hoje|agora|amanha|ontem|talvez|acho que)\b/i.test(content)) return json({ok:true,stored:false,reason:"low_durability"});
  const category=/\b(prefiro|prefer[eê]ncia)\b/i.test(source)?"preference":/\b(objetivo)\b/i.test(source)?"goal":/\b(projeto)\b/i.test(source)?"project":"decision";
  const now=new Date().toISOString(), normalized=norm(content);
  const candidates=await env.DB.prepare("SELECT id,content,confidence FROM alfred_memories WHERE user_id=? AND status='active' AND category=? ORDER BY updated_at DESC LIMIT 100").bind(user.id,category).all();
  const duplicate=(candidates.results||[]).find(row=>{const old=norm(row.content); const a=new Set(old.split(" ")); const b=new Set(normalized.split(" ")); let n=0; for(const w of b) if(a.has(w))n++; return n/Math.max(1,new Set([...a,...b]).size)>=0.72});
  if(duplicate){
    await env.DB.prepare("UPDATE alfred_memories SET confidence=MIN(5,confidence+1),updated_at=? WHERE id=? AND user_id=?").bind(now,duplicate.id,user.id).run();
    return json({ok:true,stored:true,deduplicated:true});
  }
  const id=crypto.randomUUID();
  await env.DB.prepare("INSERT INTO alfred_memories(id,user_id,category,content,source_type,source_ref,confidence,status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
    .bind(id,user.id,category,content,"explicit_user_instruction","auto-learn",3,"active",now,now).run();
  return json({ok:true,stored:true,id,category,confidence:3},201);
}
