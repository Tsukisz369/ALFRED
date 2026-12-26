import { searchKnowledge, KNOWLEDGE_BASE_VERSION } from "../_knowledge-base.js";
import { json, sameOrigin, getUser, rateLimit } from "../_auth.js";

async function ensure(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS knowledge_entries (
    id TEXT PRIMARY KEY, owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    question TEXT NOT NULL, answer TEXT NOT NULL, source_url TEXT NOT NULL,
    source_title TEXT, status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL, verified_at TEXT, expires_at TEXT
  )`).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS knowledge_status_idx ON knowledge_entries(status, created_at DESC)").run();
}

function clean(v,n){return String(v??"").trim().slice(0,n);}
function validUrl(v){try{const u=new URL(v);return u.protocol==="https:"||u.protocol==="http:";}catch{return false;}}

export async function onRequestGet({request,env}) {
  const user=await getUser(request,env); if(!user)return json({error:"Não autenticado."},401);
  await ensure(env.DB);
  const url=new URL(request.url);
  if(url.searchParams.get("pending")==="1"){
    const adminKey=env.ALFRED_KNOWLEDGE_ADMIN_KEY;
    if(!adminKey||request.headers.get("X-Alfred-Admin-Key")!==adminKey)return json({error:"Revisão administrativa não autorizada."},403);
    const pending=await env.DB.prepare("SELECT id,question,answer,source_url,source_title,created_at FROM knowledge_entries WHERE status='pending' ORDER BY created_at ASC LIMIT 50").all();
    return json({entries:pending.results||[]});
  }
  if(url.searchParams.get("mine")==="1"){
    const mine=await env.DB.prepare("SELECT id,question,source_url,source_title,status,created_at FROM knowledge_entries WHERE owner_id=? ORDER BY created_at DESC LIMIT 50").bind(user.id).all();
    return json({entries:mine.results||[]});
  }
  const q=clean(url.searchParams.get("q"),220);
  if(!q)return json({entries:[],knowledgeBaseVersion:KNOWLEDGE_BASE_VERSION});
  const limit=Math.max(1,Math.min(8,Number(url.searchParams.get("limit"))||5));
  const offline=searchKnowledge(q,limit).map(item=>({
    id:"offline:"+item.id,question:item.title,answer:item.content,source_url:null,
    source_title:"Base local do Alfred · "+item.category,kind:"offline",
    score:item.score,coverage:item.coverage
  }));
  let verified=[];
  try {
    const terms=q.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").split(/[^a-z0-9]+/).filter(x=>x.length>2).slice(0,5);
    if(terms.length){
      const clauses=terms.map(()=>"(question LIKE ? OR answer LIKE ?)").join(" AND ");
      const binds=[new Date().toISOString(),...terms.flatMap(term=>[`%${term}%`,`%${term}%`])];
      const rows=await env.DB.prepare(`SELECT id,question,answer,source_url,source_title,verified_at,expires_at FROM knowledge_entries
        WHERE status='verified' AND (expires_at IS NULL OR expires_at > ?) AND ${clauses}
        ORDER BY verified_at DESC LIMIT 8`).bind(...binds).all();
      verified=(rows.results||[]).map(item=>({...item,kind:"verified"}));
    }
  } catch(error) { console.warn("Memória coletiva D1 indisponível; usando base local:",error?.message||error); }
  return json({entries:[...verified,...offline].slice(0,limit),knowledgeBaseVersion:KNOWLEDGE_BASE_VERSION});
}

export async function onRequestPost({request,env}) {
  if(!sameOrigin(request))return json({error:"Origem não permitida."},403);
  const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
  const rate=await rateLimit(request,env,`knowledge:${user.id}`,10,3600);if (!rate.ok) return json({error:"Limite de contribuições atingido."}, 429, rate.headers);
  let b;try{b=await request.json();}catch{return json({error:"Dados inválidos."},400);}
  const question=clean(b.question,500),answer=clean(b.answer,5000),sourceUrl=clean(b.source_url,1000),sourceTitle=clean(b.source_title,300);
  if(question.length<5||answer.length<10||!validUrl(sourceUrl))return json({error:"Informe pergunta, resposta e URL de fonte válida."},400);
  await ensure(env.DB);
  const id=crypto.randomUUID(),now=new Date().toISOString();
  await env.DB.prepare("INSERT INTO knowledge_entries (id,owner_id,question,answer,source_url,source_title,status,created_at) VALUES (?,?,?,?,?,?,?,?)")
    .bind(id,user.id,question,answer,sourceUrl,sourceTitle,"pending",now).run();
  return json({ok:true,id,status:"pending",message:"Contribuição guardada para revisão. Ela ainda não será usada como conhecimento coletivo verificado."},201);
}

export async function onRequestPut({request,env}) {
  if(!sameOrigin(request))return json({error:"Origem não permitida."},403);
  const adminKey=env.ALFRED_KNOWLEDGE_ADMIN_KEY;
  if(!adminKey||request.headers.get("X-Alfred-Admin-Key")!==adminKey)return json({error:"Revisão administrativa não autorizada."},403);
  let b;try{b=await request.json();}catch{return json({error:"Dados inválidos."},400);}
  const id=clean(b.id,80),status=b.status==="verified"?"verified":b.status==="rejected"?"rejected":null;
  if(!id||!status)return json({error:"ID ou status inválido."},400);
  let expiresAt=null;
  if(b.expires_at){const date=new Date(b.expires_at);if(Number.isNaN(date.getTime())||date.getTime()<=Date.now())return json({error:"A validade precisa ser uma data futura válida."},400);expiresAt=date.toISOString();}
  await ensure(env.DB);
  const now=new Date().toISOString();
  await env.DB.prepare("UPDATE knowledge_entries SET status=?, verified_at=?, expires_at=COALESCE(?,expires_at) WHERE id=?").bind(status,status==="verified"?now:null,expiresAt,id).run();
  let githubArchived=false,githubError=null;
  if(status==="verified"&&env.ALFRED_KNOWLEDGE_GITHUB_TOKEN){
    try{
      const entry=await env.DB.prepare("SELECT question,answer,source_url,source_title,verified_at,expires_at FROM knowledge_entries WHERE id=?").bind(id).first();
      const bytes=new TextEncoder().encode(JSON.stringify({id,...entry},null,2));
      let binary="";for(const byte of bytes)binary+=String.fromCharCode(byte);
      const response=await fetch("https://api.github.com/repos/Tsukisz369/ALFRED/contents/knowledge/verified/"+id+".json",{
        method:"PUT",
        headers:{"Authorization":"Bearer "+env.ALFRED_KNOWLEDGE_GITHUB_TOKEN,"Accept":"application/vnd.github+json","X-GitHub-Api-Version":"2022-11-28","Content-Type":"application/json","User-Agent":"Alfred-Knowledge"},
        body:JSON.stringify({message:"Add verified Alfred knowledge entry "+id,content:btoa(binary),branch:"main"}),
        signal:AbortSignal.timeout(12000)
      });
      if(!response.ok){const detail=await response.json().catch(()=>({}));throw new Error(detail.message||"GitHub HTTP "+response.status);}
      githubArchived=true;
    }catch(error){githubError=error.message;}
  }
  return json({ok:true,status,githubArchived,githubError});
}

export async function onRequestOptions(){return new Response(null,{status:204});}
