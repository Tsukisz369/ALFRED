import { json, sameOrigin, getUser, rateLimit } from "../_auth.js";

async function ensureTable(db) {
  await db.prepare(`
    CREATE TABLE IF NOT EXISTS github_connections (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      repo_owner TEXT NOT NULL,
      repo_name TEXT NOT NULL,
      default_branch TEXT NOT NULL,
      encrypted_token TEXT NOT NULL,
      iv TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `).run();
}
function fromHex(value) {
  if (!/^[a-f0-9]{64}$/i.test(value || "")) throw new Error("GITHUB_TOKEN_ENCRYPTION_KEY deve ter exatamente 64 caracteres hexadecimais.");
  return new Uint8Array((value.match(/.{2}/g)||[]).map(x=>parseInt(x,16)));
}
function toB64(bytes) {
  let s=""; for(const b of new Uint8Array(bytes))s+=String.fromCharCode(b); return btoa(s);
}
function fromB64(text) {
  const s=atob(text); const out=new Uint8Array(s.length); for(let i=0;i<s.length;i++)out[i]=s.charCodeAt(i); return out;
}
async function encryptToken(token, env) {
  const key=await crypto.subtle.importKey("raw",fromHex(env.GITHUB_TOKEN_ENCRYPTION_KEY),{name:"AES-GCM"},false,["encrypt"]);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(token));
  return {encrypted_token:toB64(encrypted),iv:toB64(iv)};
}
async function decryptToken(row, env) {
  const key=await crypto.subtle.importKey("raw",fromHex(env.GITHUB_TOKEN_ENCRYPTION_KEY),{name:"AES-GCM"},false,["decrypt"]);
  const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:fromB64(row.iv)},key,fromB64(row.encrypted_token));
  return new TextDecoder().decode(plain);
}
function apiHeaders(token) {
  return { "Authorization":"Bearer "+token, "Accept":"application/vnd.github+json", "X-GitHub-Api-Version":"2022-11-28", "User-Agent":"Alfred-Assistant" };
}
async function getConnection(db,userId) {
  await ensureTable(db);
  return db.prepare("SELECT * FROM github_connections WHERE user_id=?").bind(userId).first();
}
function validPath(path) {
  return typeof path==="string" && path.length>0 && path.length<=400 && !path.startsWith("/") && !path.split("/").some(p=>p===".."||p==="."||!p);
}
async function githubFetch(url,token,options={}) {
  const response=await fetch(url,{...options,headers:{...apiHeaders(token),...(options.headers||{})},signal:AbortSignal.timeout(15000)});
  let data={};try{data=await response.json();}catch{}
  if(!response.ok) throw new Error(data.message||"GitHub respondeu HTTP "+response.status);
  return data;
}

export async function onRequestGet({request,env}) {
  const user=await getUser(request,env); if(!user)return json({error:"Não autenticado."},401);
  const rate=await rateLimit(request,env,`github:${user.id}`,40,60);if(!rate.ok)return json({error:"Limite de operações GitHub atingido. Aguarde um minuto."},429);
  if(!env.GITHUB_TOKEN_ENCRYPTION_KEY)return json({connected:false,configured:false,error:"Integração GitHub aguardando a chave de criptografia no Cloudflare."});
  try{
    const row=await getConnection(env.DB,user.id); if(!row)return json({connected:false,configured:true});
    const url=new URL(request.url),path=url.searchParams.get("path");
    if(!path)return json({connected:true,configured:true,repository:row.repo_owner+"/"+row.repo_name,branch:row.default_branch});
    if(!validPath(path))return json({error:"Caminho de arquivo inválido."},400);
    const token=await decryptToken(row,env);
    const data=await githubFetch("https://api.github.com/repos/"+encodeURIComponent(row.repo_owner)+"/"+encodeURIComponent(row.repo_name)+"/contents/"+path.split("/").map(encodeURIComponent).join("/")+"?ref="+encodeURIComponent(row.default_branch),token);
    if(Array.isArray(data)||data.type!=="file"||!data.content)return json({error:"O caminho não corresponde a um arquivo de texto."},400);
    const raw=fromB64(data.content.replace(/\s/g,""));
    if(raw.length>300000)return json({error:"O arquivo ultrapassa o limite de 300 KB para edição no Alfred."},413);
    return json({file:{path,sha:data.sha,content:new TextDecoder("utf-8",{fatal:false}).decode(raw),size:data.size,branch:row.default_branch,repository:row.repo_owner+"/"+row.repo_name}});
  }catch(error){return json({error:"Não foi possível ler o arquivo do GitHub.",detail:error.message},502);}
}

export async function onRequestPost({request,env}) {
  if(!sameOrigin(request))return json({error:"Origem não permitida."},403);
  const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
  const rate=await rateLimit(request,env,`github-connect:${user.id}`,5,3600);if(!rate.ok)return json({error:"Limite de tentativas de conexão GitHub atingido."},429);
  if(!env.GITHUB_TOKEN_ENCRYPTION_KEY)return json({error:"Configure GITHUB_TOKEN_ENCRYPTION_KEY no Cloudflare para habilitar a integração."},503);
  let body;try{body=await request.json();}catch{return json({error:"Dados inválidos."},400);}
  const token=String(body.token||"").trim(),owner=String(body.owner||"").trim(),repo=String(body.repo||"").trim();
  if(token.length<20||token.length>500||! /^[A-Za-z0-9-]+$/.test(owner)||! /^[A-Za-z0-9_.-]+$/.test(repo))return json({error:"Informe um token válido e o proprietário/repositório."},400);
  try{
    const account=await githubFetch("https://api.github.com/user",token);
    const repository=await githubFetch("https://api.github.com/repos/"+encodeURIComponent(owner)+"/"+encodeURIComponent(repo),token);
    if(!repository.permissions?.push)return json({error:"O token não tem permissão de escrita neste repositório. Conceda apenas Contents: Read and write e Metadata: Read-only."},403);
    const encrypted=await encryptToken(token,env);
    await ensureTable(env.DB);
    await env.DB.prepare(`
      INSERT INTO github_connections (user_id,repo_owner,repo_name,default_branch,encrypted_token,iv,updated_at)
      VALUES (?,?,?,?,?,?,?)
      ON CONFLICT(user_id) DO UPDATE SET repo_owner=excluded.repo_owner,repo_name=excluded.repo_name,default_branch=excluded.default_branch,encrypted_token=excluded.encrypted_token,iv=excluded.iv,updated_at=excluded.updated_at
    `).bind(user.id,owner,repo,repository.default_branch||"main",encrypted.encrypted_token,encrypted.iv,new Date().toISOString()).run();
    return json({ok:true,connected:true,account:account.login,repository:owner+"/"+repo,branch:repository.default_branch||"main"});
  }catch(error){return json({error:"Não foi possível conectar ao GitHub.",detail:error.message},502);}
}

export async function onRequestPut({request,env}) {
  if(!sameOrigin(request))return json({error:"Origem não permitida."},403);
  const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
  const rate=await rateLimit(request,env,`github-write:${user.id}`,10,60);if(!rate.ok)return json({error:"Limite de commits atingido. Aguarde um minuto."},429);
  if(!env.GITHUB_TOKEN_ENCRYPTION_KEY)return json({error:"Integração GitHub não configurada."},503);
  let body;try{body=await request.json();}catch{return json({error:"Dados inválidos."},400);}
  const path=String(body.path||""),content=String(body.content??""),sha=String(body.sha||""),message=String(body.message||"Atualização feita pelo Alfred").slice(0,200);
  if(!validPath(path)||!sha||content.length>300000)return json({error:"Arquivo, SHA ou conteúdo inválido. Limite de 300 KB."},400);
  try{
    const row=await getConnection(env.DB,user.id);if(!row)return json({error:"GitHub não conectado."},404);
    const token=await decryptToken(row,env);
    const bytes=new TextEncoder().encode(content);const bodyB64=toB64(bytes);
    const data=await githubFetch("https://api.github.com/repos/"+encodeURIComponent(row.repo_owner)+"/"+encodeURIComponent(row.repo_name)+"/contents/"+path.split("/").map(encodeURIComponent).join("/"),token,{
      method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({message,content:bodyB64,sha,branch:row.default_branch})
    });
    return json({ok:true,commit:data.commit?.sha,commitUrl:data.commit?.html_url,fileSha:data.content?.sha,path});
  }catch(error){return json({error:"Não foi possível gravar o arquivo no GitHub.",detail:error.message},502);}
}

export async function onRequestDelete({request,env}) {
  if(!sameOrigin(request))return json({error:"Origem não permitida."},403);
  const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
  await ensureTable(env.DB);
  await env.DB.prepare("DELETE FROM github_connections WHERE user_id=?").bind(user.id).run();
  return json({ok:true,disconnected:true});
}
