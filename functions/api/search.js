import { json, getUser, rateLimit } from "../_auth.js";
import { searchWeb } from "../_web-search.js";
import { searchResearchSources } from "../_research-sources.js";

function mergeResults(primary, research) {
  const merged=[],seen=new Set();
  for(const item of [...(primary||[]),...(research||[])]) {
    if(!item?.url||seen.has(item.url))continue;
    seen.add(item.url);merged.push(item);
  }
  return merged.slice(0,15);
}

export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, "search:" + user.id, 20, 60);
  if (!rate.ok) return json({ error: "Limite de 20 buscas por minuto atingido. Aguarde um pouco." }, 429);
  const query = new URL(request.url).searchParams.get("q") || "";
  const [web,research] = await Promise.allSettled([searchWeb(query),searchResearchSources(query,env)]);
  const webData=web.status==="fulfilled"?web.value:{results:[],searched:false,message:"Busca geral indisponível."};
  const researchData=research.status==="fulfilled"?research.value:{results:[],engines:[],attempted:0};
  const results=mergeResults(webData.results,researchData.results);
  return json({
    ...webData,
    results,
    researchSources:researchData.engines,
    researchSourcesAttempted:researchData.attempted,
    sufficientResults:results.length>0,
    message:results.length?null:(webData.message||"As fontes consultadas não retornaram resultados úteis.")
  },200,{"Cache-Control":"no-store"});
}

export async function onRequestOptions() { return new Response(null, { status: 204 }); }
