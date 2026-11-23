import { json, getUser, rateLimit } from "../_auth.js";

async function ensure(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS qa_examples (id TEXT PRIMARY KEY, dataset TEXT NOT NULL, question TEXT NOT NULL, answer TEXT NOT NULL, language TEXT NOT NULL DEFAULT 'en', license TEXT NOT NULL, source_url TEXT NOT NULL, split TEXT, metadata_json TEXT, created_at TEXT NOT NULL)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS qa_dataset_language_idx ON qa_examples(dataset,language)").run();
}
function normalize(value) {
  return String(value || "").toLocaleLowerCase("pt-BR").normalize("NFD")
    .replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9 ]/g," ").replace(/\s+/g," ").trim();
}
export function buildQaSearchPlan(query, { language = "auto", dataset = "all", limit = 5 } = {}) {
  const terms = normalize(query).split(" ").filter(term => term.length > 2).slice(0, 6);
  const filters = [];
  const binds = [];
  const normalizedLanguage = String(language || "auto").toLowerCase().slice(0, 8);
  const normalizedDataset = String(dataset || "all").toLowerCase().slice(0, 40);
  if (normalizedLanguage !== "auto") {
    filters.push("language=?");
    binds.push(normalizedLanguage);
  }
  if (normalizedDataset !== "all") {
    filters.push("dataset=?");
    binds.push(normalizedDataset);
  }
  const clauses = terms.map(() => "(question LIKE ? OR answer LIKE ?)").join(" AND ");
  binds.push(...terms.flatMap(term => ["%" + term + "%", "%" + term + "%"]));
  return {
    terms,
    where: [...filters, clauses].filter(Boolean).join(" AND "),
    binds,
    limit: Math.max(1, Math.min(8, Number(limit) || 5)),
    language: normalizedLanguage,
    dataset: normalizedDataset,
  };
}

export async function onRequestGet({request,env}) {
  const user=await getUser(request,env);
  if(!user)return json({error:"Não autenticado."},401);
  const rate=await rateLimit(request,env,"qa:"+user.id,30,60);
  if(!rate.ok)return json({error:"Limite de consultas à base de perguntas atingido."},429);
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
    const [rows, inventory] = await Promise.all([
      env.DB.prepare("SELECT id,dataset,question,answer,language,license,source_url,split FROM qa_examples WHERE "+plan.where+" LIMIT ?")
        .bind(...plan.binds,plan.limit*3).all(),
      env.DB.prepare("SELECT dataset, COUNT(*) AS count FROM qa_examples GROUP BY dataset").all(),
    ]);
    const counts = Object.fromEntries((inventory.results||[]).map(row=>[String(row.dataset),Number(row.count)||0]));
    const loaded = Object.values(counts).some(count=>count>0);
    const scored=(rows.results||[]).map(row=>{
      const qn=normalize(row.question),an=normalize(row.answer);
      const matched=plan.terms.filter(term=>qn.includes(term)||an.includes(term)).length;
      return {...row,score:matched/plan.terms.length};
    }).filter(row=>row.score>=0.34).sort((a,b)=>b.score-a.score).slice(0,plan.limit);
    return json({
      examples:scored,query:q,language:plan.language,dataset:plan.dataset,
      languagesSearched:plan.language==="auto"?"all":[plan.language],
      attributionRequired:true,
      searched:true,
      resultCount:scored.length,
      datasetStatus:{
        loaded,
        counts,
        message:loaded
          ? (scored.length ? "Foram encontrados exemplos correspondentes." : "Os datasets estão importados, mas nenhum exemplo correspondeu à consulta lexical.")
          : "A tabela existe, mas nenhum registro de MKQA ou Natural Questions foi importado para este banco."
      }
    });
  } catch(error) {
    console.error("QA dataset lookup failed:",error);
    return json({error:"A base de perguntas ainda não foi importada ou está indisponível.",examples:[],datasetStatus:{loaded:false,counts:{}}},503);
  }
}
export async function onRequestOptions(){return new Response(null,{status:204});}
