import { json, getUser, rateLimit } from "../_auth.js";

/**
 * Pesquisa factual do Alfred.
 * Retorna poucos resultados, com correspondência lexical e diversidade de domínios.
 */
export async function onRequestGet(context) {
  const { request, env } = context;
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, `search:${user.id}`, 20, 60);
  if (!rate.ok) return json({ error: "Limite de 20 buscas por minuto atingido. Aguarde um pouco." }, 429);

  const url = new URL(request.url);
  const query = (url.searchParams.get("q") || "").trim().slice(0, 400);
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
  if (!query) return new Response(JSON.stringify({ results: [], query, searched: false }), { headers });

  const normalizar = value => String(value || "").toLocaleLowerCase("pt-BR")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ");
  const stopwords = new Set(["que","como","qual","quais","quem","quando","onde","para","por","com","uma","uns","das","dos","de","da","do","em","no","na","nos","nas","e","ou","a","o","as","os","um","ser","foi","sao","sua","seu","sobre","lista","liste","todos","todas","ordem","cronologica"]);
  const termos = normalizar(query).split(/\s+/).filter(t => t.length > 1 && !stopwords.has(t));
  const resultados = [];
  const urls = new Set();
  const hosts = new Set();

  const add = item => {
    if (!item?.title || !item?.url || !/^https?:\/\//i.test(item.url)) return;
    let parsed;
    try { parsed = new URL(item.url); } catch { return; }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return;
    const host = parsed.hostname.toLowerCase().replace(/^www\./,"");
    if (!host || /(^|\.)duckduckgo\.com$/.test(host) || /(^|\.)doubleclick\.net$/.test(host)) return;
    const cleanUrl = parsed.origin + parsed.pathname.replace(/\/$/,"") + parsed.search;
    if (urls.has(cleanUrl)) return;
    urls.add(cleanUrl);
    const title = String(item.title).replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim().slice(0,220);
    const snippet = String(item.snippet||"").replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim().slice(0,700);
    const titleText = normalizar(title), snippetText = normalizar(snippet);
    const matches = termos.filter(term=>titleText.includes(term)||snippetText.includes(term));
    const score = termos.length ? termos.reduce((n,term)=>n+(titleText.includes(term)?3:snippetText.includes(term)?1:0),0)/(termos.length*3) : 0;
    const coverage = termos.length ? matches.length/termos.length : 0;
    resultados.push({title,snippet,url:cleanUrl,source:host,relevance:Number(score.toFixed(3)),coverage:Number(coverage.toFixed(3)),_host:host});
  };

  try {
    const response = await fetch("https://html.duckduckgo.com/html/?q="+encodeURIComponent(query)+"&kl=br-pt",{
      headers:{"User-Agent":"Mozilla/5.0 (compatible; AlfredAssistant/1.0)"},
      signal:AbortSignal.timeout(9000)
    });
    if(response.ok){
      const html=await response.text();
      const blocks=html.match(/<div[^>]*class="[^"]*result[^"]*"[^>]*>[\s\S]*?(?=<div[^>]*class="[^"]*result[^"]*"|<\/body>)/gi)||[];
      for(const block of blocks){
        const link=block.match(/<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
        if(!link)continue;
        let target=link[1].replace(/&amp;/g,"&");
        try{const parsed=new URL(target,"https://duckduckgo.com");const redirected=parsed.searchParams.get("uddg");if(redirected)target=decodeURIComponent(redirected);}catch{}
        const title=link[2].replace(/<[^>]+>/g," ").replace(/&amp;/g,"&").replace(/&#x27;/g,"'").replace(/&quot;/g,'"').replace(/&lt;/g,"<").replace(/&gt;/g,">");
        const snippetMatch=block.match(/<(?:a|div)[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div)>/i);
        const snippet=snippetMatch?.[1]?.replace(/<[^>]+>/g," ").replace(/&amp;/g,"&").replace(/&#x27;/g,"'").replace(/&quot;/g,'"').replace(/&lt;/g,"<").replace(/&gt;/g,">")||"";
        add({title,snippet,url:target});
        if(resultados.length>=10)break;
      }
    }
  }catch{}

  const consultaJuridica=/\b(juizado|processo judicial|indenização|defensoria|lei vigente|jurisprudência|stf|stj|direito do consumidor|procon)\b/i.test(query);
  const ordenados=resultados
    .filter(item=>termos.length>0&&item.coverage>=0.5&&item.relevance>=0.5)
    .sort((a,b)=>b.relevance-a.relevance||b.coverage-a.coverage);
  const finais=[];
  for(const item of ordenados){
    if(hosts.has(item._host))continue;
    if(consultaJuridica&&!/(^|\.)(gov\.br|jus\.br|stf\.jus\.br|stj\.jus\.br|cnj\.jus\.br)$/.test(item._host))continue;
    hosts.add(item._host);
    const {_host,...publicItem}=item;
    finais.push(publicItem);
    if(finais.length===3)break;
  }
  return new Response(JSON.stringify({
    results:finais,query,searched:true,sufficientResults:finais.length>0,
    message:finais.length?null:"A pesquisa não encontrou fontes com correspondência suficiente. Não foram adicionados links genéricos."
  }),{headers});
}
export async function onRequestOptions(){return new Response(null,{status:204});}
