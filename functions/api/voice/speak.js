import { json, getUser, rateLimit, sameOrigin } from "../../_auth.js";

function decodeBase64(value) {
  const binary=atob(value);
  const bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++) bytes[i]=binary.charCodeAt(i);
  return bytes;
}

export async function onRequestPost({request,env}) {
  if(!sameOrigin(request)) return json({error:"Origem não autorizada."},403);
  const user=await getUser(request,env);
  if(!user) return json({error:"Não autenticado."},401);
  const rate=await rateLimit(request,env,"voice-speak:"+user.id,30,60);
  if(!rate.ok) return json({error:"Limite temporário de síntese de voz atingido."},429);
  if(!env.AI) return json({error:"O serviço de voz do Cloudflare não está disponível."},503);
  let body; try{body=await request.json();}catch{return json({error:"Pedido inválido."},400);}
  const text=String(body.text||"").replace(/https?:\/\/\S+/g," ").replace(/[#*_>]/g," ").replace(/\s+/g," ").trim().slice(0,4500);
  if(!text) return json({error:"Não há texto para falar."},400);
  try {
    const result=await env.AI.run("google/gemini-3.1-flash-tts",{text,voice:"Kore"});
    let bytes=null;
    if(typeof result==="string") bytes=decodeBase64(result);
    else if(result?.audio && typeof result.audio==="string") bytes=decodeBase64(result.audio);
    else if(result?.audio instanceof Uint8Array) bytes=result.audio;
    else if(result?.audio instanceof ArrayBuffer) bytes=new Uint8Array(result.audio);
    else if(result instanceof ArrayBuffer) bytes=new Uint8Array(result);
    else if(result instanceof Uint8Array) bytes=result;
    if(!bytes?.length) throw new Error("O modelo não retornou áudio reconhecível.");
    return new Response(bytes,{status:200,headers:{"Content-Type":"audio/wav","Cache-Control":"no-store","Content-Length":String(bytes.byteLength)}});
  } catch(error) {
    console.error("Falha na síntese de voz:",error?.message||error);
    return json({error:"Não foi possível gerar a resposta em áudio."},502);
  }
}

export async function onRequestOptions(){return new Response(null,{status:204});}
