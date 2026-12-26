import { json, getUser, sameOrigin, rateLimit } from "../_auth.js";
import { validateStateToken } from "../_state-guard.js";

const ALLOWED_SERVICES = new Set([
  "media_player.turn_on","media_player.turn_off","media_player.media_play_pause","media_player.media_stop",
  "media_player.volume_set","media_player.select_source",
  "remote.turn_on","remote.turn_off",
  "light.turn_on","light.turn_off",
  "switch.turn_on","switch.turn_off"
]);
const CONFIRM_SERVICES = new Set(["media_player.turn_off","remote.turn_off","light.turn_off","switch.turn_off"]);

async function ensure(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS home_integrations (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, base_url TEXT NOT NULL, token_ciphertext TEXT NOT NULL, iv TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)").run();
}
function base64(bytes) {
  let binary="";for(const byte of new Uint8Array(bytes))binary+=String.fromCharCode(byte);return btoa(binary);
}
function unbase64(value) {
  const binary=atob(String(value||""));return Uint8Array.from(binary,char=>char.charCodeAt(0));
}
function encryptionKey(env) {
  const value=String(env.HOME_INTEGRATION_ENCRYPTION_KEY||"").trim();
  if(!/^[a-f0-9]{64}$/i.test(value))throw new Error("Configure HOME_INTEGRATION_ENCRYPTION_KEY com 32 bytes em hexadecimal.");
  const bytes=new Uint8Array(value.match(/.{2}/g).map(part=>parseInt(part,16)));
  return crypto.subtle.importKey("raw",bytes,{name:"AES-GCM"},false,["encrypt","decrypt"]);
}
async function encryptToken(token,env) {
  const key=await encryptionKey(env),iv=crypto.getRandomValues(new Uint8Array(12));
  const ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(token));
  return {iv:base64(iv),ciphertext:base64(ciphertext)};
}
async function decryptToken(row,env) {
  const key=await encryptionKey(env);
  const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:unbase64(row.iv)},key,unbase64(row.token_ciphertext));
  return new TextDecoder().decode(plain);
}
export function allowedBaseUrl(value,env) {
  let url;
  try{url=new URL(value)}catch{return null}
  const allowed=String(env.ALFRED_HOME_ALLOWED_HOSTS||"").split(",").map(x=>x.trim().toLowerCase()).filter(Boolean);
  if(url.protocol!=="https:"||url.username||url.password||url.port&&url.port!=="443"||url.pathname!=="/"||url.search||url.hash)return null;
  if(!allowed.includes(url.hostname.toLowerCase()))return null;
  return url.origin;
}
function normalizeHomeEntities(states) {
  return (Array.isArray(states)?states:[]).filter(item=>/^(media_player|remote|light|switch)\.[a-z0-9_]+$/.test(item.entity_id||""))
    .map(item=>({entity_id:item.entity_id,name:item.attributes?.friendly_name||item.entity_id,state:item.state,domain:item.entity_id.split(".")[0]}));
}
export function isAllowedEntityService(service,entityId) {
  return ALLOWED_SERVICES.has(service)
    && /^(media_player|remote|light|switch)\.[a-z0-9_]+$/.test(entityId||"")
    && entityId.split(".")[0]===service.split(".")[0];
}
async function loadIntegration(userId,env) {
  await ensure(env.DB);
  return env.DB.prepare("SELECT base_url,token_ciphertext,iv FROM home_integrations WHERE user_id=?").bind(userId).first();
}
async function haFetch(baseUrl,token,path,options={}) {
  const response=await fetch(baseUrl+path,{
    ...options,
    headers:{Authorization:"Bearer "+token,Accept:"application/json","Content-Type":"application/json",...(options.headers||{})},
    signal:AbortSignal.timeout(10000)
  });
  const data=await response.json().catch(()=>null);
  if(!response.ok)throw new Error(data?.message||data?.error||"Home Assistant respondeu HTTP "+response.status);
  return data;
}

export async function onRequestGet({request,env}) {
  const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
  const rate=await rateLimit(request,env,"home:"+user.id,30,60);if (!rate.ok) return json({error:"Limite de consultas domésticas atingido."}, 429, rate.headers);
  const row=await loadIntegration(user.id,env);
  if(!row)return json({connected:false});
  const url=new URL(request.url);
  if(url.searchParams.get("action")!=="entities")return json({connected:true,host:new URL(row.base_url).hostname});
  try{
    const token=await decryptToken(row,env),states=await haFetch(row.base_url,token,"/api/states");
    const entities=normalizeHomeEntities(states);
    return json({connected:true,entities});
  }catch(error){return json({error:"Não foi possível consultar os dispositivos Home Assistant.",detail:String(error.message||error).slice(0,300)},502);}
}

export async function onRequestPost({request,env}) {
  if(!sameOrigin(request))return json({error:"Origem não permitida."},403);
  const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
  const rate=await rateLimit(request,env,"home-write:"+user.id,20,60);if (!rate.ok) return json({error:"Limite de comandos domésticos atingido."}, 429, rate.headers);
  let body;try{body=await request.json()}catch{return json({error:"JSON inválido."},400)}
  await ensure(env.DB);
  if(body.action==="connect"){
    const baseUrl=allowedBaseUrl(body.base_url,env),token=String(body.token||"").trim();
    if(!baseUrl)return json({error:"URL inválida ou host não autorizado. Configure o host HTTPS em ALFRED_HOME_ALLOWED_HOSTS no Cloudflare."},400);
    if(token.length<20||token.length>4096)return json({error:"Informe um token de acesso válido do Home Assistant."},400);
    try{
      await haFetch(baseUrl,token,"/api/");
      const encrypted=await encryptToken(token,env),now=new Date().toISOString();
      await env.DB.prepare("INSERT INTO home_integrations (user_id,base_url,token_ciphertext,iv,created_at,updated_at) VALUES (?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET base_url=excluded.base_url,token_ciphertext=excluded.token_ciphertext,iv=excluded.iv,updated_at=excluded.updated_at")
        .bind(user.id,baseUrl,encrypted.ciphertext,encrypted.iv,now,now).run();
      return json({ok:true,connected:true,host:new URL(baseUrl).hostname});
    }catch(error){return json({error:"Não foi possível autenticar no Home Assistant.",detail:String(error.message||error).slice(0,300)},502);}
  }
  if(body.action==="call"){
    const service=String(body.service||""),entityId=String(body.entity_id||"");
    if(!ALLOWED_SERVICES.has(service))return json({error:"Serviço doméstico não permitido."},400);
    if(!/^(media_player|remote|light|switch)\.[a-z0-9_]+$/.test(entityId)||entityId.split(".")[0]!==service.split(".")[0])return json({error:"Entidade incompatível com o serviço solicitado."},400);
    if(CONFIRM_SERVICES.has(service)&&body.confirmed!==true)return json({error:"Esta ação exige confirmação explícita."},409);
    const payload={entity_id:entityId};
    if(service==="media_player.volume_set"){
      const volume=Number(body.volume_level);if(!Number.isFinite(volume)||volume<0||volume>1)return json({error:"Volume deve estar entre 0 e 1."},400);
      payload.volume_level=volume;
    }
    if(service==="media_player.select_source"){
      const source=String(body.source||"").trim().slice(0,100);if(!source)return json({error:"Informe a fonte de mídia."},400);
      payload.source=source;
    }
    const row=await loadIntegration(user.id,env);if(!row)return json({error:"Home Assistant não conectado."},409);
    try{
      const token=await decryptToken(row,env);
      if (body.stateToken) {
        const states = await haFetch(row.base_url,token,"/api/states");
        const currentEntities = normalizeHomeEntities(states);
        const valid = await validateStateToken({ token: body.stateToken, state: currentEntities, scope: "home-assistant:entities", userId: user.id });
        if (!valid) return json({ error: "O estado dos dispositivos mudou. Releia a lista antes de tentar novamente.", code: "stale_state" }, 409);
      }
      await haFetch(row.base_url,token,"/api/services/"+service.replace(".","/"),{method:"POST",body:JSON.stringify(payload)});
      return json({ok:true,service,entity_id:entityId});
    }catch(error){return json({error:"O Home Assistant não confirmou o comando.",detail:String(error.message||error).slice(0,300)},502);}
  }
  return json({error:"Ação não reconhecida."},400);
}
export async function onRequestDelete({request,env}) {
  if(!sameOrigin(request))return json({error:"Origem não permitida."},403);
  const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
  await ensure(env.DB);
  await env.DB.prepare("DELETE FROM home_integrations WHERE user_id=?").bind(user.id).run();
  return json({ok:true,connected:false});
}
export async function onRequestOptions(){return new Response(null,{status:204});}
