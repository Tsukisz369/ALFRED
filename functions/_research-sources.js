import { parseDuckDuckGoResults } from "./_web-search.js";

const USER_AGENT = "AlfredResearch/1.0 (+https://alfred.kimpierre.com.br)";
const STOP = new Set(["que","como","qual","quais","quem","quando","onde","para","por","com","uma","uns","das","dos","de","da","do","em","no","na","nos","nas","e","ou","a","o","as","os","um","ser","foi","sao","sobre","pesquise","pesquisar","pesquisa","fontes","fonte","academica","academicas","academico","academicos","artigo","artigos","estudo","estudos","trabalho","trabalhos","bibliografia","referencias","referencia","encontre","buscar","busque","liste","indique","priorize","diretamente","abordem","formas","regime","apresente","autoria","ano","instituicao","periodico","doi","endereco","verificavel","explique","pertinencia","cada","tese","teses","dissertacao","dissertacoes","trabalho","trabalhos"]);

function clean(value, limit = 700) {
  return String(value || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ").trim().slice(0, limit);
}

function normalizeResearchQuery(query) {
  return clean(query, 400).replace(/milirar/gi, "militar").replace(/ditadura\s+civil\s+militar/gi, "ditadura militar");
}

function termsOf(query) {
  return normalizeResearchQuery(query).toLocaleLowerCase("pt-BR").normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/)
    .filter(term => term.length > 2 && !STOP.has(term)).slice(0, 12);
}

function isAcademicResearchQuery(query) {
  const normalized = normalizeResearchQuery(query).toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return /\b(pesquis|fontes?|academ|artigos?|estudos?|bibliografia|referencias|teses?|dissertacoes?|historiograf|producao cientifica)\b/.test(normalized);
}

function academicQueryVariants(query) {
  const core = termsOf(query).join(" ");
  // Uma consulta temática enxuta evita multiplicar subrequests sem melhorar a precisão.
  return core ? [core] : [];
}
async function collectVariants(queries, fn) {
  const settled = await Promise.allSettled(queries.map(query => fn(query)));
  return settled.flatMap(item => item.status === "fulfilled" && Array.isArray(item.value) ? item.value : []);
}

async function requestJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { "User-Agent": USER_AGENT, Accept: "application/json", ...(options.headers || {}) },
    signal: AbortSignal.timeout(4500),
  });
  if (!response.ok) throw new Error("HTTP " + response.status);
  return response.json();
}

function result(title, snippet, url, source, kind, metadata = {}) {
  if (!title || !url) return null;
  try {
    const parsed = new URL(url);
    if (!["https:", "http:"].includes(parsed.protocol)) return null;
    return { title: clean(title, 240), snippet: clean(snippet, 900), url: parsed.href, source, kind, ...metadata };
  } catch { return null; }
}

async function institutionalRepositorySearch(query, domain, label) {
  const url = new URL("https://html.duckduckgo.com/html/");
  url.search = new URLSearchParams({ q: "site:" + domain + " " + query, kl: "br-pt" });
  const response = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; AlfredAssistant/1.0)", Accept: "text/html" },
    signal: AbortSignal.timeout(4500),
  });
  if (!response.ok) throw new Error("HTTP " + response.status);
  const parsed = parseDuckDuckGoResults(await response.text(), query, 4);
  return parsed.map(item => ({
    ...result(item.title, item.snippet, item.url, label, "scholarly", { institution: label }),
    relevance: item.relevance,
    coverage: item.coverage,
  })).filter(Boolean);
}

async function wikipedia(query) {
  const lang = /[áàâãéêíóôõúç]/i.test(query) ? "pt" : "en";
  const url = new URL("https://" + lang + ".wikipedia.org/w/api.php");
  url.search = new URLSearchParams({ action:"query", list:"search", srsearch:query, srlimit:"3", format:"json", origin:"*" });
  const data = await requestJson(url);
  return (data.query?.search || []).map(item => result(item.title, item.snippet, "https://" + lang + ".wikipedia.org/wiki/" + encodeURIComponent(item.title.replace(/ /g,"_")), "Wikipedia", "encyclopedia")).filter(Boolean);
}

async function crossref(query) {
  const url = new URL("https://api.crossref.org/works");
  url.search = new URLSearchParams({ "query.bibliographic":query, rows:"3", select:"DOI,title,author,published,URL,abstract,type" });
  const data = await requestJson(url, { headers:{ "User-Agent": USER_AGENT + " mailto:alfred@kimpierre.com.br" } });
  return (data.message?.items || []).map(item => {
    const authors = (item.author || []).slice(0, 8).map(a => [a.given, a.family].filter(Boolean).join(" ")).filter(Boolean);
    const year = item.published?.["date-parts"]?.[0]?.[0] || item.created?.["date-parts"]?.[0]?.[0] || null;
    const doi = item.DOI || null;
    const journal = item["container-title"]?.[0] || null;
    const snippet = [clean(item.abstract || "", 700), authors.join(", "), year, journal].filter(Boolean).join(" · ");
    return result(item.title?.[0], snippet, item.URL || (doi ? "https://doi.org/" + doi : ""), "Crossref", "scholarly", { authors, year, doi, journal, recordType: item.type || null });
  }).filter(Boolean);
}

function reconstructOpenAlexAbstract(index) {
  if (!index || typeof index !== "object") return "";
  const words = [];
  for (const [word, positions] of Object.entries(index)) {
    for (const position of Array.isArray(positions) ? positions : []) words[position] = word;
  }
  return words.filter(Boolean).join(" ");
}

async function openAlex(query) {
  const url = new URL("https://api.openalex.org/works");
  url.search = new URLSearchParams({ search:query, "per-page":"3", select:"id,display_name,publication_year,doi,authorships,primary_location,abstract_inverted_index" });
  const data = await requestJson(url);
  return (data.results || []).map(item => {
    const authors = (item.authorships || []).slice(0, 8).map(a => a.author?.display_name).filter(Boolean);
    const journal = item.primary_location?.source?.display_name || null;
    const abstract = clean(reconstructOpenAlexAbstract(item.abstract_inverted_index), 700);
    return result(item.display_name, [abstract, authors.join(", "), item.publication_year, journal].filter(Boolean).join(" · "), item.doi || item.primary_location?.landing_page_url || item.id, "OpenAlex", "scholarly", { authors, year: item.publication_year || null, doi: item.doi ? item.doi.replace(/^https?:\/\/doi.org\//i, "") : null, journal });
  }).filter(Boolean);
}

async function arxiv(query) {
  const url = new URL("https://export.arxiv.org/api/query");
  url.search = new URLSearchParams({ search_query:"all:" + query, start:"0", max_results:"3", sortBy:"relevance" });
  const response = await fetch(url, { headers:{ "User-Agent":USER_AGENT, Accept:"application/atom+xml" }, signal:AbortSignal.timeout(4500) });
  if (!response.ok) throw new Error("HTTP " + response.status);
  const xml = await response.text();
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(match => {
    const block=match[1], title=block.match(/<title>([\s\S]*?)<\/title>/)?.[1];
    const summary=block.match(/<summary>([\s\S]*?)<\/summary>/)?.[1];
    const link=block.match(/<id>([\s\S]*?)<\/id>/)?.[1];
    return result(title, summary, link, "arXiv", "preprint");
  }).filter(Boolean);
}

async function github(query) {
  const url = new URL("https://api.github.com/search/repositories");
  url.search = new URLSearchParams({ q:query, sort:"stars", order:"desc", per_page:"3" });
  const data = await requestJson(url, { headers:{ Accept:"application/vnd.github+json" } });
  return (data.items || []).map(item => result(item.full_name, item.description || "Repositório de código · " + (item.language || "linguagem não informada") + " · " + item.stargazers_count + " estrelas", item.html_url, "GitHub", "repository")).filter(Boolean);
}

async function huggingFace(query) {
  const url = new URL("https://huggingface.co/api/datasets");
  url.search = new URLSearchParams({ search:query, limit:"3", sort:"downloads", direction:"-1" });
  const data = await requestJson(url);
  return (Array.isArray(data) ? data : []).map(item => result(item.id, "Dataset no Hugging Face · " + (item.downloads ?? "downloads não informados") + " downloads", "https://huggingface.co/datasets/" + item.id, "Hugging Face", "dataset")).filter(Boolean);
}

async function googleCse(query, env) {
  if (!env.GOOGLE_SEARCH_API_KEY || !env.GOOGLE_SEARCH_ENGINE_ID) return [];
  const url = new URL("https://www.googleapis.com/customsearch/v1");
  url.search = new URLSearchParams({ key:env.GOOGLE_SEARCH_API_KEY, cx:env.GOOGLE_SEARCH_ENGINE_ID, q:query, num:"5" });
  const data = await requestJson(url);
  return (data.items || []).map(item=>result(item.title,item.snippet,item.link,"Google Programmable Search","web")).filter(Boolean);
}

async function brave(query, env) {
  if (!env.BRAVE_SEARCH_API_KEY) return [];
  const url = new URL("https://api.search.brave.com/res/v1/web/search");
  url.search = new URLSearchParams({ q:query, count:"5", country:"BR", search_lang:"pt" });
  const data = await requestJson(url,{headers:{"X-Subscription-Token":env.BRAVE_SEARCH_API_KEY}});
  return (data.web?.results || []).map(item=>result(item.title,item.description,item.url,"Brave Search","web")).filter(Boolean);
}

async function tavily(query, env) {
  if (!env.TAVILY_API_KEY) return [];
  const data = await requestJson("https://api.tavily.com/search",{
    method:"POST",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({api_key:env.TAVILY_API_KEY,query,max_results:5,search_depth:"basic",include_answer:false})
  });
  return (data.results || []).map(item=>result(item.title,item.content,item.url,"Tavily","web")).filter(Boolean);
}

async function runTasksWithConcurrency(tasks, concurrency = 6) {
  const results = new Array(tasks.length);
  let cursor = 0;
  const workerCount = Math.min(Math.max(1, concurrency), tasks.length);
  await Promise.all(Array.from({ length: workerCount }, async () => {
    while (true) {
      const index = cursor++;
      if (index >= tasks.length) return;
      try {
        results[index] = { status: "fulfilled", value: await tasks[index]() };
      } catch (reason) {
        results[index] = { status: "rejected", reason };
      }
    }
  }));
  return results;
}

export async function searchResearchSources(query, env = {}) {
  const cleanQuery = normalizeResearchQuery(query);
  const terms = termsOf(cleanQuery);
  if (terms.length === 0) return { results:[], engines:[], attempted:0 };
  const academic = isAcademicResearchQuery(query);
  const variants = academic ? academicQueryVariants(cleanQuery) : [cleanQuery];
  const institutional = [
    ["Saber Aberto · UNEB","saberaberto.uneb.br","Saber Aberto · UNEB"],
    ["Repositório Institucional UFBA","repositorio.ufba.br","Repositório Institucional UFBA"],
    ["Teses e Dissertações USP","teses.usp.br","Biblioteca Digital de Teses e Dissertações · USP"],
    ["BDTD · IBICT","bdtd.ibict.br","Biblioteca Digital de Teses e Dissertações · IBICT"],
    ["SciELO","scielo.br","SciELO"],
    ["DOAJ","doaj.org","Directory of Open Access Journals"],
    ["Periódicos UFBA","periodicos.ufba.br","Periódicos UFBA"],
    ["Revistas USP","revistas.usp.br","Revistas USP"],
  ];
  const tasks = academic ? [
    ["Crossref",true,()=>crossref(variants[0])],
    ["OpenAlex",true,()=>openAlex(variants[0])],
    ...institutional.slice(0,5).map(([name,domain,label])=>[name,true,()=>institutionalRepositorySearch(variants[0],domain,label)]),
    ["Google Programmable Search",Boolean(env.GOOGLE_SEARCH_API_KEY&&env.GOOGLE_SEARCH_ENGINE_ID),()=>collectVariants(variants.slice(0,2),q=>googleCse(q,env))],
    ["Brave Search",Boolean(env.BRAVE_SEARCH_API_KEY),()=>collectVariants(variants.slice(0,2),q=>brave(q,env))],
    ["Tavily",Boolean(env.TAVILY_API_KEY),()=>collectVariants(variants.slice(0,2),q=>tavily(q,env))],
  ] : [
    ["Wikipedia",true,()=>wikipedia(cleanQuery)],
    ["Crossref",true,()=>crossref(cleanQuery)],
    ["OpenAlex",true,()=>openAlex(cleanQuery)],
    ...institutional.slice(0,6).map(([name,domain,label])=>[name,true,()=>institutionalRepositorySearch(cleanQuery,domain,label)]),
    ["arXiv",true,()=>arxiv(cleanQuery)],
    ["GitHub",true,()=>github(cleanQuery)],
    ["Hugging Face",true,()=>huggingFace(cleanQuery)],
    ["Google Programmable Search",Boolean(env.GOOGLE_SEARCH_API_KEY&&env.GOOGLE_SEARCH_ENGINE_ID),()=>googleCse(cleanQuery,env)],
    ["Brave Search",Boolean(env.BRAVE_SEARCH_API_KEY),()=>brave(cleanQuery,env)],
    ["Tavily",Boolean(env.TAVILY_API_KEY),()=>tavily(cleanQuery,env)],
  ];
  const enabled=tasks.filter(task=>task[1]);
  const settled = await runTasksWithConcurrency(enabled.map(([, ,run])=>run), 6);
  const results=[], seen=new Set(), engines=[];
  let cursor=0;
  for(const [name,configured] of tasks){
    if(!configured){engines.push({name,ok:false,configured:false,count:0});continue;}
    const item=settled[cursor++];
    if(item.status!=="fulfilled"){engines.push({name,ok:false,configured:true,count:0});continue;}
    engines.push({name,ok:true,configured:true,count:item.value.length});
    for(const entry of item.value){
      if(!entry || seen.has(entry.url))continue;
      seen.add(entry.url);results.push(entry);
    }
  }
  return {results:results.slice(0,24),engines,attempted:tasks.length,academic,queries:academic?variants:undefined};
}
