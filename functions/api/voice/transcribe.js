import { json, getUser, rateLimit, sameOrigin } from "../../_auth.js";

export async function onRequestPost({request,env}) {
  if(!sameOrigin(request)) return json({error:"Origem não autorizada."},403);
  const user=await getUser(request,env);
  if(!user) return json({error:"Não autenticado."},401);
  const rate=await rateLimit(request,env,"voice-transcribe:"+user.id,20,60);
  if (!rate.ok) return json({error:"Limite temporário de transcrições atingido."}, 429, rate.headers);
  if(!env.AI) return json({error:"O serviço de reconhecimento de voz do Cloudflare não está disponível."},503);
  let form;
  try { form=await request.formData(); } catch { return json({error:"Áudio inválido."},400); }
  const audio=form.get("audio");
  if(!(audio instanceof File) || audio.size<1000 || audio.size>8*1024*1024) return json({error:"Envie um áudio válido de até 8 MB."},400);
  const allowed=["audio/webm","audio/mp4","audio/m4a","audio/wav","audio/ogg","audio/mpeg"];
  if(audio.type && !allowed.some(type=>audio.type.toLowerCase().startsWith(type))) return json({error:"Formato de áudio não suportado: "+audio.type},415);
  try {
    const bytes=new Uint8Array(await audio.arrayBuffer());
    const result=await env.AI.run("@cf/openai/whisper",{audio:[...bytes]});
    const transcript=String(result?.text||"").trim();
    if(!transcript) return json({text:"",empty:true});
    return json({text:transcript.slice(0,12000),model:"@cf/openai/whisper"});
  } catch(error) {
    console.error("Falha na transcrição:",error?.message||error);
    return json({error:"Não foi possível transcrever o áudio neste momento."},502);
  }
}

export async function onRequestOptions(){return new Response(null,{status:204});}
