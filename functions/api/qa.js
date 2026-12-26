import { json, getUser, rateLimit } from "../_auth.js";
import { normalizarTermosMKQA, rankearExemplosMKQA } from "../_qa-context.js";

async function ensure(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS qa_examples (id TEXT PRIMARY KEY, dataset TEXT NOT NULL, question TEXT NOT NULL, answer TEXT NOT NULL, language TEXT NOT NULL DEFAULT 'en', license TEXT NOT NULL, source_url TEXT NOT NULL, split TEXT, metadata_json TEXT, created_at TEXT NOT NULL)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS qa_dataset_language_idx ON qa_examples(dataset,language)").run();
  await db.prepare("CREATE TABLE IF NOT EXISTS qa_embedding_usage (usage_date TEXT PRIMARY KEY, requests INTEGER NOT NULL DEFAULT 0)").run();
}
function normalize(value) {
  return String(value || "").toLocaleLowerCase("pt-BR").normalize("NFD")
    .replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim();
}
export function buildQaSearchPlan(query, { language = "auto", dataset = "all", limit = 5 } = {}) {
  const terms = normalizarTermosMKQA(query);
  const filters = [];
  const filterBinds = [];
  const normalizedLanguage = String(language || "auto").toLowerCase().slice(0, 8);
  const normalizedDataset = String(dataset || "all").toLowerCase().slice(0, 40);
  if (normalizedLanguage !== "auto") {
    filters.push("language=?");
    filterBinds.push(normalizedLanguage);
  }
  if (normalizedDataset !== "all") {
    filters.push("dataset=?");
    filterBinds.push(normalizedDataset);
  }
  const strict = terms.map(() => "(question LIKE ? OR answer LIKE ?)").join(" AND ");
  const broad = terms.map(() => "(question LIKE ? OR answer LIKE ?)").join(" OR ");
  const termBinds = terms.flatMap(term => ["%" + term + "%", "%" + term + "%"]);
  return {
    terms,
    where: [...filters, strict].filter(Boolean).join(" AND "),
    binds: [...filterBinds, ...termBinds],
    broadWhere: [...filters, broad].filter(Boolean).join(" AND "),
    broadBinds: [...filterBinds, ...termBinds],
    limit: Math.max(1, Math.min(8, Number(limit) || 5)),
    language: normalizedLanguage,
    dataset: normalizedDataset,
  };
}

async function reservarCotaEmbeddings(db) {
  const day = new Date().toISOString().slice(0, 10);
  const row = await db.prepare(`
    INSERT INTO qa_embedding_usage (usage_date, requests) VALUES (?, 1)
    ON CONFLICT(usage_date) DO UPDATE SET requests = qa_embedding_usage.requests + 1
    WHERE qa_embedding_usage.requests < ?
    RETURNING requests
  `).bind(day, 250).first();
  return Boolean(row);
}

export async function onRequestGet({request,env}) {
  const user=await getUser(request,env);
  if(!user)return json({error:"Não autenticado."},401);
  const rate=await rateLimit(request,env,"qa:"+user.id,30,60);
  if (!rate.ok) return json({error:"Limite de consultas à base de perguntas atingido."}, 429, rate.headers);
  const url=new URL(request.url),q=String(url.searchParams.get("q")||"").trim().slice(0,300);
  if(q.length<3)return json({examples:[],searched:false,datasetStatus:{loaded:false,counts:{}}});
  const plan=buildQaSearchPlan(q,{
    language:url.searchParams.get("lang")||"auto",
    dataset:url.searchParams.get("dataset")||"all",
    limit:url.searchParams.get("limit")||5,
  });
  if(!plan.terms.length)return json({examples:[],searched:false,datasetStatus:{loaded:false,counts:{}}});
  try {
    await ensure(env.DB);
    const candidateLimit=Math.min(80,Math.max(24,plan.limit*12));
    let rows=await env.DB.prepare("SELECT id,dataset,question,answer,language,license,source_url,split FROM qa_examples WHERE "+plan.where+" LIMIT ?")
      .bind(...plan.binds,candidateLimit).all();
    let searchMode="strict";
    if(!(rows.results||[]).length && plan.terms.length>1) {
      rows=await env.DB.prepare("SELECT id,dataset,question,answer,language,license,source_url,split FROM qa_examples WHERE "+plan.broadWhere+" LIMIT ?")
        .bind(...plan.broadBinds,candidateLimit).all();
      searchMode="or-fallback";
    }
    const [inventory, semanticBudget] = await Promise.all([
      env.DB.prepare("SELECT dataset, COUNT(*) AS count FROM qa_examples GROUP BY dataset").all(),
      env.AI && (rows.results||[]).length ? reservarCotaEmbeddings(env.DB) : Promise.resolve(false),
    ]);
    const counts=Object.fromEntries((inventory.results||[]).map(row=>[String(row.dataset),Number(row.count)||0]));
    const loaded=Object.values(counts).some(count=>count>0);
    const ranked=await rankearExemplosMKQA(rows.results||[],q,{
      ai:semanticBudget?env.AI:null,limit:plan.limit
    });
    return json({
      examples:ranked.results,query:q,language:plan.language,dataset:plan.dataset,
      languagesSearched:plan.language==="auto"?"all":[plan.language],
      attributionRequired:true,searched:true,resultCount:ranked.results.length,
      searchMode:ranked.semanticUsed?"semantic+lexical":searchMode,
      semanticSearch:ranked.semanticUsed,
      embeddingModel:ranked.semanticUsed?"@cf/baai/bge-m3":null,
      datasetStatus:{
        loaded,counts,
        message:loaded
          ? (ranked.results.length ? "Foram encontrados exemplos por busca híbrida (termos + embeddings)." : "A base está carregada, mas não foram encontrados candidatos relevantes.")
          : "A tabela existe, mas nenhum registro de MKQA ou Natural Questions foi importado para este banco."
      }
    });
  } catch(error) {
    console.error("QA dataset lookup failed:",error);
    return json({error:"A base de perguntas ainda não foi importada ou está indisponível.",examples:[],datasetStatus:{loaded:false,counts:{}}},503);
  }
}
export async function onRequestOptions(){return new Response(null,{status:204});}
