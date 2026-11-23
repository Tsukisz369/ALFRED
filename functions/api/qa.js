import { json, getUser, rateLimit } from "../_auth.js";

async function ensure(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS qa_examples (id TEXT PRIMARY KEY, dataset TEXT NOT NULL, question TEXT NOT NULL, answer TEXT NOT NULL, language TEXT NOT NULL DEFAULT 'en', license TEXT NOT NULL, source_url TEXT NOT NULL, split TEXT, metadata_json TEXT, created_at TEXT NOT NULL)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS qa_dataset_language_idx ON qa_examples(dataset,language)").run();
}
function normalize(value) {
  return String(value || "").toLocaleLowerCase("pt-BR").normalize("NFD")
    .replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim();
}
export async function onRequestGet({request,env}) {
  const user=await getUser(request,env);
  if(!user)return json({error:"Não autenticado."},401);
  const rate=await rateLimit(request,env,"qa:"+user.id,30,60);
  if(!rate.ok)return json({error:"Limite de consultas à base de perguntas atingido."},429);
  const url=new URL(request.url),q=String(url.searchParams.get("q")||"").trim().slice(0,300);
  if(q.length<3)return json({examples:[],searched:false});
  const language=String(url.searchParams.get("lang")||"pt").slice(0,8);
  const dataset=String(url.searchParams.get("dataset")||"").slice(0,40);
  const terms=normalize(q).split(" ").filter(x=>x.length>2).slice(0,6);
  if(!terms.length)return json({examples:[],searched:false});
  try {
    await ensure(env.DB);
    const clauses=terms.map(()=>"(question LIKE ? OR answer LIKE ?)").join(" AND ");
    const binds=[language,...terms.flatMap(term=>["%"+term+"%","%"+term+"%"])];
    let filter="language=?";
    if(dataset){filter+=" AND dataset=?";binds.splice(1,0,dataset);}
    const limit=Math.max(1,Math.min(8,Number(url.searchParams.get("limit"))||5));
    const rows=await env.DB.prepare("SELECT id,dataset,question,answer,language,license,source_url,split FROM qa_examples WHERE "+filter+" AND "+clauses+" LIMIT ?").bind(...binds,limit*3).all();
    const scored=(rows.results||[]).map(row=>{
      const qn=normalize(row.question),an=normalize(row.answer);
      const matched=terms.filter(term=>qn.includes(term)||an.includes(term)).length;
      return {...row,score:matched/terms.length};
    }).filter(row=>row.score>=0.34).sort((a,b)=>b.score-a.score).slice(0,limit);
    return json({examples:scored,query:q,language,dataset:dataset||null,attributionRequired:true});
  } catch(error) {
    console.error("QA dataset lookup failed:",error);
    return json({error:"A base de perguntas ainda não foi importada ou está indisponível.",examples:[]},503);
  }
}
export async function onRequestOptions(){return new Response(null,{status:204});}
