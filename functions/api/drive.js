import { json, sameOrigin, getUser, rateLimit } from "../_auth.js";

const REDIRECT_URI="https://alfred.kimpierre.com.br/api/drive/callback";
const SCOPES=["https://www.googleapis.com/auth/drive.file"];
function keyBytes(hex){if(!/^[a-f0-9]{64}$/i.test(hex||""))throw new Error("DRIVE_TOKEN_ENCRYPTION_KEY precisa ter 64 caracteres hexadecimais.");return new Uint8Array((hex.match(/.{2}/g)||[]).map(x=>parseInt(x,16)));}
function b64(bytes){let s="";for(const b of new Uint8Array(bytes))s+=String.fromCharCode(b);return btoa(s);}
function unb64(s){const x=atob(s);return Uint8Array.from(x,c=>c.charCodeAt(0));}
async function seal(value,env){const key=await crypto.subtle.importKey("raw",keyBytes(env.DRIVE_TOKEN_ENCRYPTION_KEY),{name:"AES-GCM"},false,["encrypt"]);const iv=crypto.getRandomValues(new Uint8Array(12));const data=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(JSON.stringify(value)));return {cipher:b64(data),iv:b64(iv)};}
async function unseal(row,env){const key=await crypto.subtle.importKey("raw",keyBytes(env.DRIVE_TOKEN_ENCRYPTION_KEY),{name:"AES-GCM"},false,["decrypt"]);const data=await crypto.subtle.decrypt({name:"AES-GCM",iv:unb64(row.iv)},key,unb64(row.encrypted_tokens));return JSON.parse(new TextDecoder().decode(data));}
async function ensure(db){await db.prepare(`CREATE TABLE IF NOT EXISTS drive_connections(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,folder_id TEXT NOT NULL,encrypted_tokens TEXT NOT NULL,iv TEXT NOT NULL,expires_at TEXT NOT NULL,updated_at TEXT NOT NULL)`).run();await db.prepare(`CREATE TABLE IF NOT EXISTS drive_oauth_states(state TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires_at TEXT NOT NULL)`).run();}
function configuration(env){
 const missing=["GOOGLE_CLIENT_ID","GOOGLE_CLIENT_SECRET","DRIVE_TOKEN_ENCRYPTION_KEY"].filter(name=>!env[name]);
 const invalid=[];
 if(env.DRIVE_TOKEN_ENCRYPTION_KEY&&!/^[a-f0-9]{64}$/i.test(env.DRIVE_TOKEN_ENCRYPTION_KEY))invalid.push("DRIVE_TOKEN_ENCRYPTION_KEY");
 return {configured:missing.length===0&&invalid.length===0,missing,invalid,message:missing.length||invalid.length?"Configure as credenciais do Google Drive nas variáveis de ambiente do Cloudflare.":null};
}
function ready(env){return configuration(env).configured;}
async function getTokens(db,user,env){await ensure(db);const row=await db.prepare("SELECT * FROM drive_connections WHERE user_id=?").bind(user.id).first();if(!row)return null;let tokens=await unseal(row,env);if(Date.now()<Date.parse(row.expires_at)-60000)return {...tokens,folderId:row.folder_id};if(!tokens.refresh_token)throw new Error("A conexão expirou. Conecte novamente o Google Drive.");const form=new URLSearchParams({client_id:env.GOOGLE_CLIENT_ID,client_secret:env.GOOGLE_CLIENT_SECRET,refresh_token:tokens.refresh_token,grant_type:"refresh_token"});const r=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:form});const fresh=await r.json();if(!r.ok)throw new Error(fresh.error_description||fresh.error||"Falha ao renovar o acesso Google.");tokens={...tokens,...fresh,refresh_token:tokens.refresh_token};const sealed=await seal(tokens,env);const expiry=new Date(Date.now()+(Number(tokens.expires_in)||3600)*1000).toISOString();await db.prepare("UPDATE drive_connections SET encrypted_tokens=?,iv=?,expires_at=?,updated_at=? WHERE user_id=?").bind(sealed.cipher,sealed.iv,expiry,new Date().toISOString(),user.id).run();return {...tokens,folderId:row.folder_id};}
async function google(url,token,options={}) {
 const { timeoutMs=20000, ...fetchOptions } = options;
 const r=await fetch(url,{
  ...fetchOptions,
  headers:{Authorization:"Bearer "+token,...(fetchOptions.headers||{})},
  signal:AbortSignal.timeout(timeoutMs)
 });
 if(!r.ok){
  let d={};try{d=await r.json()}catch{}
  throw new Error(d.error?.message||"Google Drive respondeu HTTP "+r.status);
 }
 return r;
 }
export async function onRequestGet({request,env}){
 const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
 const readRate=await rateLimit(request,env,`drive-read:${user.id}`,60,60);if (!readRate.ok) return json({error:"Limite de consultas ao Google Drive atingido. Aguarde um minuto."}, 429, readRate.headers);
 const config=configuration(env);if(!config.configured)return json({...config,connected:false});
 await ensure(env.DB);const url=new URL(request.url),action=url.searchParams.get("action")||"status";
 if(action==="connect"){
  const state=b64(crypto.getRandomValues(new Uint8Array(32))).replace(/[+/=]/g,"");
  await env.DB.prepare("INSERT INTO drive_oauth_states(state,user_id,expires_at) VALUES(?,?,?)").bind(state,user.id,new Date(Date.now()+10*60*1000).toISOString()).run();
  const auth=new URL("https://accounts.google.com/o/oauth2/v2/auth");auth.searchParams.set("client_id",env.GOOGLE_CLIENT_ID);auth.searchParams.set("redirect_uri",REDIRECT_URI);auth.searchParams.set("response_type","code");auth.searchParams.set("scope",SCOPES.join(" "));auth.searchParams.set("access_type","offline");auth.searchParams.set("prompt","consent");auth.searchParams.set("state",state);
  return Response.redirect(auth.toString(),302);
 }
 const row=await env.DB.prepare("SELECT folder_id FROM drive_connections WHERE user_id=?").bind(user.id).first();
 if(action==="status")return json({configured:true,connected:Boolean(row),folder:row?"Alfred Biblioteca":null});
 if(!row)return json({error:"Google Drive ainda não conectado."},409);
 try{
  const tokens=await getTokens(env.DB,user,env);
  if(action==="list"){
   const files=[];
   let pageToken=url.searchParams.get("pageToken")||"";
   let pages=0;
   do{
    const params=new URLSearchParams({
     q:"'"+tokens.folderId+"' in parents and trashed=false",
     pageSize:"100",
     orderBy:"modifiedTime desc",
     fields:"nextPageToken,files(id,name,mimeType,size,modifiedTime)"
    });
    if(pageToken)params.set("pageToken",pageToken);
    const response=await google("https://www.googleapis.com/drive/v3/files?"+params.toString(),tokens.access_token);
    const page=await response.json();
    files.push(...(page.files||[]));
    pageToken=page.nextPageToken||"";
    pages++;
   }while(pageToken&&pages<5);
   return json({files,nextPageToken:pageToken||null});
  }
  if(action==="read"){
   const id=String(url.searchParams.get("id")||"");if(!id||id.length>200)return json({error:"ID inválido."},400);
   const metaResponse=await google("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(id)+"?fields=id,name,parents,mimeType,size",tokens.access_token);
   const meta=await metaResponse.json();
   if(!(meta.parents||[]).includes(tokens.folderId))return json({error:"Arquivo não pertence à biblioteca Alfred desta conta."},403);
   const googleDoc=meta.mimeType==="application/vnd.google-apps.document";
   const googleSheet=meta.mimeType==="application/vnd.google-apps.spreadsheet";
   if(!googleDoc&&!googleSheet&&!(String(meta.mimeType||"").startsWith("text/")||["application/json","application/xml","application/javascript"].includes(meta.mimeType)))return json({error:"Este arquivo não é texto simples nem um documento Google compatível."},415);
   if(!googleDoc&&!googleSheet&&Number(meta.size||0)>100000)return json({error:"Arquivo acima do limite de 100 KB para leitura pela IA."},413);
   const exportType=googleSheet?"text/csv":"text/plain";
   const contentUrl=googleDoc||googleSheet
    ?"https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(id)+"/export?mimeType="+encodeURIComponent(exportType)
    :"https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(id)+"?alt=media";
   const contentResponse=await google(contentUrl,tokens.access_token);
   const bytes=await contentResponse.arrayBuffer();
   if(bytes.byteLength>100000)return json({error:"Conteúdo acima do limite de 100 KB para leitura pela IA."},413);
   const content=new TextDecoder("utf-8",{fatal:false}).decode(bytes);
   if(content.slice(0,2000).includes(String.fromCharCode(0)))return json({error:"O arquivo parece conter dados binários."},415);
   return json({file:{id:meta.id,name:meta.name,mimeType:meta.mimeType,content:content.slice(0,24000),truncated:content.length>24000}});
  }
  if(action==="download"){
   const id=String(url.searchParams.get("id")||"");
   if(!id||id.length>200)return json({error:"ID inválido."},400);
   const metaResponse=await google("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(id)+"?fields=id,name,parents,mimeType,size",tokens.access_token);
   const meta=await metaResponse.json();
   if(!(meta.parents||[]).includes(tokens.folderId))return json({error:"Arquivo não pertence à biblioteca Alfred desta conta."},403);

   const nativeDoc=meta.mimeType==="application/vnd.google-apps.document";
   const nativeSheet=meta.mimeType==="application/vnd.google-apps.spreadsheet";
   let downloadUrl="https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(id)+"?alt=media";
   let contentType=meta.mimeType||"application/octet-stream";
   let filename=String(meta.name||"arquivo");
   if(nativeDoc){
    contentType="application/pdf";
    filename=/\.pdf$/i.test(filename)?filename:filename+".pdf";
    downloadUrl="https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(id)+"/export?mimeType=application/pdf";
   }else if(nativeSheet){
    contentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    filename=/\.xlsx$/i.test(filename)?filename:filename+".xlsx";
    downloadUrl="https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(id)+"/export?mimeType="+encodeURIComponent(contentType);
   }
   const fileResponse=await google(downloadUrl,tokens.access_token,{timeoutMs:60000});
   const headers=new Headers({
    "Content-Type":contentType,
    "Content-Disposition":"attachment; filename*=UTF-8''"+encodeURIComponent(filename),
    "Cache-Control":"private, no-store",
    "X-Content-Type-Options":"nosniff"
   });
   const size=fileResponse.headers.get("Content-Length");
   if(size)headers.set("Content-Length",size);
   return new Response(fileResponse.body,{headers});
  }
  return json({error:"Ação desconhecida."},400);
 }catch(error){return json({error:error.message},502);}
}
export async function onRequestPost({request,env}){
 if(!sameOrigin(request))return json({error:"Origem não permitida."},403);
 const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
 const config=configuration(env);if(!config.configured)return json({error:config.message,missing:config.missing,invalid:config.invalid},503);
 const rate=await rateLimit(request,env,"drive:"+user.id,30,3600);if (!rate.ok) return json({error:"Limite de operações Drive atingido."}, 429, rate.headers);

 let form;
 try{form=await request.formData()}catch{return json({error:"Não foi possível ler o arquivo enviado."},400)}
 const file=form.get("file");
 if(!(file instanceof File)||!file.size||file.size>20*1024*1024)return json({error:"Envie um arquivo válido de até 20 MB."},400);

 try{
  const tokens=await getTokens(env.DB,user,env);
  if(!tokens)return json({error:"Google Drive ainda não conectado. Conecte sua conta novamente."},409);

  const mime=String(file.type||"application/octet-stream").replace(/[\r\n]/g,"").slice(0,120);
  const metadata={name:String(file.name||"arquivo").slice(0,180),parents:[tokens.folderId]};
  const initiated=await google(
   "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,size,modifiedTime",
   tokens.access_token,
   {
    method:"POST",
    headers:{
     "Content-Type":"application/json; charset=UTF-8",
     "X-Upload-Content-Type":mime,
     "X-Upload-Content-Length":String(file.size)
    },
    body:JSON.stringify(metadata)
   }
  );
  const uploadUrl=initiated.headers.get("Location");
  if(!uploadUrl)throw new Error("O Google Drive não retornou o endereço da transferência.");
  const uploaded=await google(uploadUrl,tokens.access_token,{
   method:"PUT",
   headers:{"Content-Type":mime},
   body:file,
   timeoutMs:120000
  });
  return json({ok:true,file:await uploaded.json()},201);
 }catch(error){return json({error:error.message},502)}
}
export async function onRequestDelete({request,env}){
 if(!sameOrigin(request))return json({error:"Origem não permitida."},403);
 const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
 const url=new URL(request.url),id=url.searchParams.get("id");
 const rate=await rateLimit(request,env,"drive-delete:"+user.id,30,3600);
 if (!rate.ok) return json({error:"Limite de operações Drive atingido."}, 429, rate.headers);
 try{
  if(!id){
   await ensure(env.DB);
   await env.DB.prepare("DELETE FROM drive_connections WHERE user_id=?").bind(user.id).run();
   return json({ok:true,disconnected:true});
  }
  const tokens=await getTokens(env.DB,user,env);
  if(!tokens)return json({error:"Google Drive ainda não conectado."},409);
  const metaResponse=await google("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(id)+"?fields=id,parents",tokens.access_token);
  const meta=await metaResponse.json();
  if(!(meta.parents||[]).includes(tokens.folderId))return json({error:"Arquivo não pertence à biblioteca Alfred desta conta."},403);
  await google("https://www.googleapis.com/drive/v3/files/"+encodeURIComponent(id),tokens.access_token,{method:"DELETE"});
  return json({ok:true});
 }catch(error){return json({error:error.message},502)}
}
export async function onRequestOptions(){return new Response(null,{status:204});}
