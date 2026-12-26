import { json, getUser, rateLimit, sameOrigin } from "../../_auth.js";

function decodeBase64(value) {
  const encoded=String(value).includes(",")?String(value).slice(String(value).indexOf(",")+1):String(value);
  const binary=atob(encoded);
  const bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++) bytes[i]=binary.charCodeAt(i);
  return bytes;
}
function pcmToWav(pcm,sampleRate=24000) {
  const header=new ArrayBuffer(44),view=new DataView(header),bytes=new Uint8Array(pcm.length+44);
  const write=(offset,value)=>{for(let i=0;i<value.length;i++)view.setUint8(offset+i,value.charCodeAt(i));};
  write(0,"RIFF");view.setUint32(4,36+pcm.length,true);write(8,"WAVE");write(12,"fmt ");
  view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
  view.setUint32(24,sampleRate,true);view.setUint32(28,sampleRate*2,true);
  view.setUint16(32,2,true);view.setUint16(34,16,true);write(36,"data");view.setUint32(40,pcm.length,true);
  bytes.set(new Uint8Array(header),0);bytes.set(pcm,44);return bytes;
}

export async function onRequestPost({request,env}) {
  if(!sameOrigin(request)) return json({error:"Origem não autorizada."},403);
  const user=await getUser(request,env);
  if(!user) return json({error:"Não autenticado."},401);
  const rate=await rateLimit(request,env,"voice-speak:"+user.id,30,60);
  if (!rate.ok) return json({error:"Limite temporário de síntese de voz atingido."}, 429, rate.headers);
  if(!env.AI) return json({error:"O serviço de voz do Cloudflare não está disponível."},503);
  let body; try{body=await request.json();}catch{return json({error:"Pedido inválido."},400);}
  const text=String(body.text||"").replace(/https?:\/\/\S+/g," ").replace(/[#*_>]/g," ").replace(/\s+/g," ").trim().slice(0,4500);
  if(!text) return json({error:"Não há texto para falar."},400);
  try {
    const result=await env.AI.run("google/gemini-3.1-flash-tts",{text,voice:"Charon"});
    let bytes=null,mime="audio/wav";
    const audioValue=typeof result==="string"?result:result?.audio;
    if(typeof audioValue==="string"){
      const match=audioValue.match(/^data:([^;,]+)?(?:;[^,]*)?,/i);
      mime=match?.[1]||"audio/wav";
      bytes=decodeBase64(audioValue);
    }else if(result?.audio instanceof Uint8Array)bytes=result.audio;
    else if(result?.audio instanceof ArrayBuffer)bytes=new Uint8Array(result.audio);
    else if(result instanceof ArrayBuffer)bytes=new Uint8Array(result);
    else if(result instanceof Uint8Array)bytes=result;
    if(!bytes?.length)throw new Error("O modelo não retornou áudio reconhecível.");
    if(mime==="audio/l16"||mime==="audio/pcm") {bytes=pcmToWav(bytes,24000);mime="audio/wav";}
    return new Response(bytes,{status:200,headers:{"Content-Type":mime,"Cache-Control":"no-store","Content-Length":String(bytes.byteLength)}});
  } catch(error) {
    console.error("Falha na síntese de voz:",error?.message||error);
    return json({error:"Não foi possível gerar a resposta em áudio."},502);
  }
}

export async function onRequestOptions(){return new Response(null,{status:204});}
