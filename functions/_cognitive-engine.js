const STOP = new Set(["a","o","os","as","um","uma","uns","umas","de","do","da","dos","das","em","no","na","nos","nas","por","para","com","e","ou","que","me","minha","meu","se","ao","aos","the","and","to","of","in"]);
export function normalizeText(value) {
  return String(value || "").toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9_./:@$%+-]+/g," ").trim();
}
export function tokenize(value) {
  return normalizeText(value).split(/\s+/).filter(token=>token.length>1&&!STOP.has(token)).slice(0,180);
}
function cosine(a,b) {
  const keys=new Set([...a.keys(),...b.keys()]);let dot=0,na=0,nb=0;
  for(const key of keys){const x=a.get(key)||0,y=b.get(key)||0;dot+=x*y;na+=x*x;nb+=y*y;}
  return na&&nb?dot/(Math.sqrt(na)*Math.sqrt(nb)):0;
}
function tfidfVectors(documents) {
  const df=new Map(),tokens=documents.map(tokenize);
  for(const list of tokens)for(const term of new Set(list))df.set(term,(df.get(term)||0)+1);
  return tokens.map(list=>{const counts=new Map();for(const term of list)counts.set(term,(counts.get(term)||0)+1);const vec=new Map();for(const [term,count] of counts)vec.set(term,(1+Math.log(count))*(Math.log(1+documents.length/(1+(df.get(term)||0)))+1));return vec;});
}
function extractEntities(text) {
  const input=String(text||"");
  const urls=input.match(/https?:\/\/[^\s<>"']+/gi)||[];
  const files=[...input.matchAll(/@([\w./-]+\.[a-z0-9]{1,12})/gi)].map(m=>m[1]).slice(0,12);
  const dates=input.match(/\b(?:\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?|hoje|amanha|ontem|segunda|terca|quarta|quinta|sexta|sabado|domingo)\b/gi)||[];
  const times=input.match(/\b(?:[01]?\d|2[0-3])[:h][0-5]\d\b/gi)||[];
  const money=input.match(/(?:R\$|US\$|€|£)\s?\d[\d.,]*/gi)||[];
  const repos=input.match(/\b[\w.-]+\/[\w.-]+\b/g)||[];
  return {urls:urls.slice(0,5),files,dates:dates.slice(0,5),times:times.slice(0,5),values:money.slice(0,5),repositories:repos.slice(0,5)};
}
export function classifyBuiltInIntent(text) {
  const q=normalizeText(text);
  const rules=[
    ["greeting",/^(oi|ola|bom dia|boa tarde|boa noite|e ai|tudo bem|como vai)(\s+alfred)?[!.?]*$/],
    ["thanks",/^(obrigado|obrigada|valeu|agradecido|agradecida)(\s+alfred)?[!.?]*$/],
    ["help",/^(ajuda|socorro|o que voce faz|como voce pode ajudar)[?!.]*$/],
    ["open_developer",/\b(abrir|ir para|acessar)\b.*\b(desenvolvedor)\b/],
    ["open_coding",/\b(abrir|ir para|acessar)\b.*\b(programacao|codigo)\b/],
    ["stop_screen",/\b(parar|pare|encerrar|encerre|desligar)\b.*\b(compartilhamento|tela)\b/],
    ["start_screen",/\b(iniciar|comecar|compartilhar)\b.*\b(tela|screen)\b/],
    ["create_reminder",/\b(lembrete|me lembre|lembrar)\b/],
    ["email_summary",/\b(resumir|resumo|buscar|procurar)\b.*\b(emails?|gmail|mensagens)\b/],
    ["weather",/\b(clima|tempo|previsao do tempo)\b/],
    ["news",/\b(noticias|ultimas noticias)\b/],
    ["home_control",/\b(ligar|desligar|acender|apagar|volume|pausar|tocar)\b.*\b(tv|luz|lampada|chromecast|dispositivo)\b/],
  ];
  for(const [intent,pattern] of rules)if(pattern.test(q))return {intent,confidence:0.99,method:"deterministic_rules"};
  return null;
}
export async function classifyIntent(db,userId,text) {
  const builtIn=classifyBuiltInIntent(text);
  const rows=await db.prepare(`SELECT i.id,i.name,i.description,i.response_text,i.slots_json,e.phrase
    FROM alfred_intents i JOIN alfred_intent_examples e ON e.intent_id=i.id AND e.user_id=i.user_id
    WHERE i.user_id=? AND i.enabled=1 ORDER BY i.updated_at DESC LIMIT 500`).bind(userId).all();
  const examples=rows.results||[];
  if(!examples.length)return builtIn?{...builtIn,entities:extractEntities(text),slots:{}}:{intent:"general",confidence:0,method:"no_training",entities:extractEntities(text),slots:{}};
  const query=String(text||"");
  const vectors=tfidfVectors([query,...examples.map(row=>row.phrase)]);
  const queryVector=vectors[0],scores=new Map();
  for(let i=0;i<examples.length;i++){const row=examples[i],score=cosine(queryVector,vectors[i+1]);scores.set(row.name,Math.max(scores.get(row.name)||0,score));}
  const ranked=[...scores].sort((a,b)=>b[1]-a[1]);
  const best=ranked[0],second=ranked[1]?.[1]||0;
  const trained=best&&best[1]>=0.18?{intent:best[0],confidence:Number(Math.min(.95,best[1]+(best[1]-second)*.15).toFixed(3)),method:"tfidf_cosine",response_text:examples.find(x=>x.name===best[0])?.response_text||"",slots:JSON.parse(examples.find(x=>x.name===best[0])?.slots_json||"[]")}:null;
  const winner=trained&&(!builtIn||trained.confidence>builtIn.confidence)?trained:builtIn;
  return winner?{...winner,entities:extractEntities(text),scores:ranked.slice(0,5).map(([intent,score])=>({intent,score:Number(score.toFixed(3))}))}:{intent:"general",confidence:0,method:"no_match",entities:extractEntities(text),slots:{}};
}
export function extractMissingSlots(required,entities,known={}) {
  const slots={...known};
  for(const name of Array.isArray(required)?required:[]){
    if(name==="date"&&entities.dates?.[0])slots.date=entities.dates[0];
    if(name==="time"&&entities.times?.[0])slots.time=entities.times[0];
    if(name==="url"&&entities.urls?.[0])slots.url=entities.urls[0];
    if(name==="file"&&entities.files?.[0])slots.file=entities.files[0];
    if(name==="repository"&&entities.repositories?.[0])slots.repository=entities.repositories[0];
    if(name==="value"&&entities.values?.[0])slots.value=entities.values[0];
  }
  return {slots,missing:(Array.isArray(required)?required:[]).filter(name=>!slots[name])};
}
export function classifyCognitiveProfile(text,requested="auto",options={}) {
  const q=String(text||"");const simple=q.length<100&&!/[\n{};]|\b(analise|compare|pesquise|implemente|arquitetura|projeto)\b/i.test(q);
  const experimentalPresets={
    human_level:{profile:"experimental",label:"Human-level-inspired · experimental"},
    agi:{profile:"experimental",label:"AGI · perfil experimental"},
    superintelligence:{profile:"experimental",label:"Superinteligência · perfil experimental"},
    self_reflective:{profile:"experimental",label:"Autorrevisão · sem autoconsciência subjetiva"},
    transcendent:{profile:"experimental",label:"Transcendente · perfil abstrato experimental"},
    cosmic:{profile:"experimental",label:"Cósmico · perfil abstrato experimental"},
    divine:{profile:"experimental",label:"Divino · metáfora de profundidade, não capacidade"},
  };
  const preset=experimentalPresets[requested]||null;
  // "auto" e "generativo" nunca significam perfil restrito. O NLU estrito exige
  // uma autorização explícita do frontend visível via allowStrictNlu.
  const normalizedRequested = String(requested || "auto").trim().toLowerCase();
  const strictNluEnabled = options?.allowStrictNlu === true;
  const profile = preset?.profile || (
    ["restricted", "domain_restricted"].includes(normalizedRequested) && strictNluEnabled ? "restricted" :
    ["auto", "general", "generative", "contextual/generative", "contextual_generativo"].includes(normalizedRequested) ? "contextual" :
    ["contextual", "reasoning", "ensemble", "experimental"].includes(normalizedRequested) ? normalizedRequested :
    "contextual"
  );
  const labels={restricted:"Restrito / Algorítmico",contextual:"Contextual / Generativo",reasoning:"Raciocínio / Estratégico",ensemble:"Ensemble / Conselho",experimental:"Meta-perfil experimental"};
  const descriptions={
    restricted:"Regras, NLU e ML leve; usa zero LLM quando uma regra resolve.",
    contextual:"Um modelo generativo com contexto pertinente e ferramentas autorizadas.",
    reasoning:"Planejamento em etapas, pré-condições e verificação de resultados; não expõe cadeia privada de pensamento.",
    ensemble:"Modelos independentes, crítica de divergências e síntese consolidada.",
    experimental:"Preset de profundidade analítica, abstração sistêmica e horizonte de planejamento. Não representa consciência, AGI, superinteligência ou capacidade transcendente/cósmica/divina."
  };
  return {profile,preset:requested,label:preset?.label||labels[profile],description:descriptions[profile],simple};
}
export function scoreBandit(rows=[],exploration=1.4) {
  const total=rows.reduce((sum,row)=>sum+Number(row.samples||0),0);
  return rows.map(row=>{const n=Number(row.samples||0),success=Number(row.successes||0),mean=(success+1)/(n+2);return {...row,success_rate:n?success/n:0,ucb:Number((mean+(n?exploration*Math.sqrt(Math.log(total+1)/n):1)).toFixed(4))};}).sort((a,b)=>b.ucb-a.ucb);
}
