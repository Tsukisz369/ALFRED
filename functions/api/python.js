import { json, sameOrigin, getUser, rateLimit } from "../_auth.js";

export async function onRequestPost({request,env}) {
  if(!sameOrigin(request))return json({error:"Origem não permitida."},403);
  const user=await getUser(request,env);if(!user)return json({error:"Não autenticado."},401);
  if(!env.ALFRED_PYTHON)return json({error:"O serviço Python ainda não está conectado. Implante python-worker e crie o Service Binding ALFRED_PYTHON."},503);
  const rate=await rateLimit(request,env,`python:${user.id}`,30,60);if(!rate.ok)return json({error:"Limite de cálculos Python atingido."},429);
  let body;try{body=await request.json();}catch{return json({error:"Pedido inválido."},400);}
  const expression=String(body.expression||"").trim();
  if(!expression||expression.length>500)return json({error:"Informe uma expressão de até 500 caracteres."},400);
  try{
    const response=await env.ALFRED_PYTHON.fetch("https://alfred-python/compute",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({expression})});
    const data=await response.json();
    return json(data,response.status);
  }catch(error){return json({error:"Falha ao executar o serviço Python.",detail:error.message},502);}
}
export async function onRequestOptions(){return new Response(null,{status:204});}
