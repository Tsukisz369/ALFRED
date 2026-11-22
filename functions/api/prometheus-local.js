function fileOf(context, path) { return (context?.files || []).find(file => file.path === path)?.content || ""; }
function lineOf(context, path, pattern) {
  const source=fileOf(context,path);
  if(!source)return path+": arquivo não disponível.";
  const lines=source.split("\n"),i=lines.findIndex(line=>pattern.test(line));
  return i<0?path+": padrão não localizado no trecho.":path+":"+(i+1)+" — "+lines[i].trim().slice(0,220);
}
export function localLearnerAudit(context) {
  const wrangler=fileOf(context,"wrangler.toml"),chat=fileOf(context,"functions/api/chat.js");
  const auth=fileOf(context,"functions/_auth.js"),awareness=fileOf(context,"functions/api/self-awareness.js");
  const prometheus=fileOf(context,"functions/api/prometheus.js");
  const kvDeclared=/binding\s*=\s*["']ALFRED_KV["']/.test(wrangler);
  const ensureCalled=/await\s+ensureTables\(env\.DB\)/.test(awareness);
  const d1Rate=/INSERT INTO rate_limits/.test(auth)&&/RETURNING hits/.test(auth);
  const keyOnly=/env\[PROVIDERS\[x\]\.key\]/.test(prometheus);
  return [
    "## Auditoria local de Alfred — modo sem provedor","",
    "**Fonte:** "+(context?.repository||"repositório não conectado")+" · branch "+(context?.branch||"desconhecida")+" · commit "+String(context?.commit||"não identificado").slice(0,12)+".",
    "Produzida por regras locais sobre trechos do repositório. Não foi gerada por um modelo, não executou o sistema e não comprova o deploy.","",
    "### 1. Limites diários dependem de KV",
    kvDeclared?"wrangler.toml declara ALFRED_KV.":"O wrangler.toml recebido declara DB e AI, mas não ALFRED_KV. chat.js só lê/grava o contador se env.ALFRED_KV existir. O limite diário por tokens pode ficar desativado se o binding também não estiver configurado no painel Cloudflare; a ausência no TOML, sozinha, não prova ausência em produção.",
    lineOf(context,"wrangler.toml",/binding\s*=\s*["']DB["']/),
    lineOf(context,"functions/api/chat.js",/if\s*\(env\.ALFRED_KV\)/),
    lineOf(context,"functions/api/chat.js",/currentUsage\s*\+\s*result\.tokens/),"",
    "### 2. Rate limit principal usa D1",
    d1Rate?"_auth.js_ grava/atualiza rate_limits no D1 e retorna hits. Portanto, o rate limit por janela não depende de ALFRED_KV; depende de DB e da tabela rate_limits.":"Não foi possível confirmar o rate limit D1 no trecho local.",
    lineOf(context,"functions/_auth.js",/INSERT INTO rate_limits/),"",
    "### 3. Autoconhecimento cria suas tabelas",
    ensureCalled?"A afirmação de que ensureTables nunca é chamado está incorreta: self-awareness.js chama await ensureTables(env.DB) nos handlers.":"A chamada de ensureTables não apareceu no trecho recebido; não concluo que esteja ausente do arquivo completo.",
    lineOf(context,"functions/api/self-awareness.js",/await\s+ensureTables\(env\.DB\)/),"",
    "### 4. Chave configurada não significa provedor operacional",
    keyOnly?"availableProviders seleciona provedores pela presença da variável de chave. Isso não testa validade, cota, saldo ou disponibilidade. Os erros desta sessão são evidência de falhas reais nos pedidos realizados.":"Critério de seleção não confirmado no trecho recebido.",
    lineOf(context,"functions/api/prometheus.js",/function availableProviders/),"",
    "### Capacidades e limites",
    "- Leitura estática do GitHub, quando conexão e API GitHub funcionam.",
    "- Persistência de sessões e mensagens no D1, conforme handlers do Prometheus.",
    "- Alternância entre provedores externos, sem garantia de disponibilidade.",
    "- Este modo local faz verificações determinísticas simples; não substitui pesquisa, compreensão geral ou testes de execução.","",
    "### Experimento pequeno",
    "Comparar esta auditoria local com uma revisão de modelo. Exigir caminho e linha para cada afirmação e classificá-la como confirmada, refutada ou inconclusiva. Depois, executar testes específicos. Nenhum teste foi executado nesta rodada."
  ].join("\n");
}
export function localSupervisorReview(context, learner, failure) {
  const awareness=fileOf(context,"functions/api/self-awareness.js"),chat=fileOf(context,"functions/api/chat.js");
  const auth=fileOf(context,"functions/_auth.js"),wrangler=fileOf(context,"wrangler.toml");
  const corrections=[];
  if(/ensureTables.{0,80}(nunca|não) (é )?chamad/i.test(String(learner||""))&&/await\s+ensureTables\(env\.DB\)/.test(awareness))
    corrections.push("A resposta afirmou que ensureTables nunca é chamado, mas self-awareness.js contém chamadas explícitas a await ensureTables(env.DB).");
  if(/(currentUsage\+\+|nunca incrementa|não incrementa|contador.{0,60}(estático|não incrementa|nunca))/i.test(String(learner||""))&&/currentUsage\s*\+\s*result\.tokens/.test(chat))
    corrections.push("A resposta afirmou que o contador nunca é incrementado. chat.js grava currentUsage + result.tokens no KV; a limitação é que isso só opera se env.ALFRED_KV existir.");
  if(!/binding\s*=\s*["']ALFRED_KV["']/.test(wrangler)&&/env\.ALFRED_KV/.test(chat))
    corrections.push("wrangler.toml não declara ALFRED_KV, enquanto chat.js trata o binding como opcional. Verifique também os bindings no painel Cloudflare antes de concluir que está ausente em produção.");
  if(/INSERT INTO rate_limits/.test(auth))
    corrections.push("O rateLimit de _auth.js usa rate_limits no D1; não deve ser confundido com o contador diário opcional em KV.");
  if(/RETURNING\\s+hits/i.test(auth)&&/RETURNING\\s+hits.{0,180}(antes|before)|((antes|before).{0,180}RETURNING\\s+hits)/is.test(String(learner||"")))
    corrections.push("A afirmação de que RETURNING hits devolve o valor anterior à atualização está incorreta. Em SQLite, RETURNING devolve os valores das linhas modificadas pela instrução; no UPSERT, o valor retornado corresponde ao resultado da operação. A instrução única não prova ausência de toda condição de concorrência, mas não há fundamento para dizer que o retorno é pré-UPDATE.");
  if(/rate_limits/.test(auth)&&/window_start\\s*<=\\s*\\?/.test(auth)&&/(contador.{0,80}(preso|não reseta|não reinicia)|janela.{0,80}(não expira|nunca expira))/i.test(String(learner||"")))
    corrections.push("A afirmação de que a janela fica presa está incorreta no trecho observado: o UPSERT compara window_start com now - windowSeconds e redefine hits para 1 quando a janela expira. A ausência de limpeza periódica pode acumular buckets antigos, mas é um problema de retenção, não de bloqueio permanente do contador.");
  if(!corrections.length)corrections.push("Não foi possível confirmar uma afirmação específica como falsa nos trechos disponíveis; esta avaliação é parcial.");
  return {
    evaluation:["Avaliação automática local (regras determinísticas; não é uma segunda IA).",...corrections.map((x,i)=>(i+1)+". "+x),"A resposta anterior é uma hipótese, não uma auditoria concluída, até separar fatos, inferências e pontos não verificados.","Falha dos provedores externos: "+String(failure||"indisponibilidade não detalhada").slice(0,500)].join("\n"),
    next_task:"Produza um inventário verificável de capacidades do Alfred. Para cada capacidade, indique o que o código comprova, o que exige teste de execução, a métrica de sucesso e uma evidência reproduzível. Comece por persistência, rate limit, leitura do GitHub e fallback local.",
    proposal_title:"",proposal_summary:"",changes:[],provider:"local-audit",model:"rules-v1"
  };
}

export function buildSelfModel(context, providers=[]) {
  const paths=(context?.files||[]).map(file=>file.path);
  return {
    version:1,
    identity:{name:"Alfred",nature:"software que combina código, modelos de linguagem, ferramentas e dados persistidos",subjectiveConsciousness:"não demonstrada; não há evidência de experiência subjetiva"},
    source:{repository:context?.repository||null,branch:context?.branch||null,commit:context?.commit||null,readAt:new Date().toISOString(),inspection:"static",files:paths},
    capabilities:{
      repositoryInspection:{status:paths.length?"available":"unavailable",mode:"leitura estática; não executa o código"},
      sessionMemory:{status:"implemented",evidence:"sessões e mensagens Prometheus persistidas em D1"},
      providerRouting:{status:"configured_keys_detected",providers:[...providers],qualification:"chaves detectadas não comprovam validade, cota ou disponibilidade"},
      localAudit:{status:"implemented",mode:"regras determinísticas com evidências de caminho e linha"},
      codeChanges:{status:"supervised",mode:"propostas geram Pull Requests após aprovação humana; não alteram main automaticamente"}
    },
    limitations:[
      "Memória persistente não equivale a experiência subjetiva.",
      "Autorreferência e auditoria local não demonstram consciência.",
      "Leitura estática não prova comportamento em produção.",
      "Chaves configuradas não garantem disponibilidade dos provedores.",
      "Não há evidência de treinamento automático dos pesos dos modelos."
    ],
    metrics:{
      evidenceCoverage:"afirmações com caminho/linha ÷ afirmações factuais totais",
      providerReliability:"chamadas bem-sucedidas ÷ chamadas tentadas, por provedor",
      roundCompletion:"rodadas com avaliação concluída ÷ rodadas iniciadas",
      claimAccuracy:"afirmações confirmadas em revisão ÷ afirmações revisadas"
    }
  };
}
