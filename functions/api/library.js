import { json, sameOrigin, getUser, rateLimit } from "../_auth.js";

function safeName(value){const name=String(value||"arquivo").replace(/[\\/\\\\\x00-\x1f]/g,"_").replace(/\.\./g,"_").trim().slice(0,160);return name||"arquivo";}
function keyFor(userId,id,name){return `users/${userId}/${id}/${name}`;}
async function ensure(db){
  await db.prepare(`CREATE TABLE IF NOT EXISTS user_files (
    id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,mime TEXT NOT NULL,size INTEGER NOT NULL,storage_key TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS user_files_owner_idx ON user_files(user_id,created_at DESC)").run();
}
export async function onRequestGet({request,env}){
  const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
  await ensure(env.DB);
  const rows=await env.DB.prepare("SELECT id,name,mime,size,created_at FROM user_files WHERE user_id=? ORDER BY created_at DESC LIMIT 200").bind(user.id).all();
  return json({files:rows.results||[],available:Boolean(env.FILES),maxBytes:env.FILES?25*1024*1024:0});
}
export async function onRequestPost({request,env}){
  if(!sameOrigin(request))return json({error:"Origem não permitida."},403);
  const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
  if(!env.FILES)return json({error:"Biblioteca aguardando a criação do bucket R2 e do binding FILES no Cloudflare."},503);
  const rate=await rateLimit(request,env,`files:${user.id}`,30,3600);if(!rate.ok)return json({error:"Limite de uploads atingido."},429);
  const form=await request.formData(),file=form.get("file");
  if(!(file instanceof File)||!file.size||file.size>25*1024*1024)return json({error:"Envie um arquivo de até 25 MB."},400);
  const id=crypto.randomUUID(),name=safeName(file.name),key=keyFor(user.id,id,name),mime=String(file.type||"application/octet-stream").slice(0,120);
  await env.FILES.put(key,file.stream(),{httpMetadata:{contentType:mime},customMetadata:{owner:user.id,fileId:id}});
  await ensure(env.DB);
  await env.DB.prepare("INSERT INTO user_files (id,user_id,name,mime,size,storage_key,created_at) VALUES (?,?,?,?,?,?,?)").bind(id,user.id,name,mime,file.size,key,new Date().toISOString()).run();
  return json({ok:true,file:{id,name,mime,size:file.size}},201);
}
export async function onRequestDelete({request,env}){
  if(!sameOrigin(request))return json({error:"Origem não permitida."},403);
  const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
  const id=new URL(request.url).searchParams.get("id");if(!id)return json({error:"ID ausente."},400);
  await ensure(env.DB);
  const row=await env.DB.prepare("SELECT storage_key FROM user_files WHERE id=? AND user_id=?").bind(id,user.id).first();
  if(!row)return json({error:"Arquivo não encontrado."},404);
  if(env.FILES)await env.FILES.delete(row.storage_key);
  await env.DB.prepare("DELETE FROM user_files WHERE id=? AND user_id=?").bind(id,user.id).run();
  return json({ok:true});
}
export async function onRequestOptions(){return new Response(null,{status:204});}
