import { json, sameOrigin, getUser, rateLimit } from "../_auth.js";

export async function onRequestPost({request,env}) {
  if(!sameOrigin(request))return json({error:"Origem não permitida."},403);
  const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
  if(!env.ALFRED_CODE_SANDBOX||!env.ALFRED_CODE_SANDBOX_SECRET)return json({error:"O sandbox Codex ainda não está conectado. Implante alfred-code-sandbox e configure o Service Binding."},503);
  const rate=await rateLimit(request,env,`code-run:${user.id}`,15,60);if(!rate.ok)return json({error:"Limite de execuções atingido."},429);
  let body;try{body=await request.json();}catch{return json({error:"Pedido inválido."},400);}
  const code=String(body.code||"");
  if(!code.trim()||code.length>16000)return json({error:"O código deve ter entre 1 e 16.000 caracteres."},400);
  try{
    const response=await env.ALFRED_CODE_SANDBOX.fetch("https://alfred-code-sandbox/run",{method:"POST",headers:{"Content-Type":"application/json","X-Alfred-Sandbox-Key":env.ALFRED_CODE_SANDBOX_SECRET},body:JSON.stringify({code})});
    const data=await response.json();return json(data,response.status);
  }catch(error){return json({error:"Falha ao executar no sandbox.",detail:error.message},502);}
}
export async function onRequestOptions(){return new Response(null,{status:204});}
