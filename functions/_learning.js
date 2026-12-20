/**
 * OpenJarvis-inspired learning primitives for Alfred.
 * Privacy-preserving traces + deterministic recommendation. No automatic
 * provider dispatch is performed by this module.
 */
const VERSION = "1.0.2";
const MAX_QUERY_CHARS = 12000;
const MIN_SAMPLES = 3;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, Number(value) || 0));
}

function classifyTask(query) {
  const q = String(query || "").toLowerCase();
  const rules = [
    ["coding", /\b(c[oó]digo|programa|debug|bug|typescript|javascript|python|api|worker|sql|regex|reposit[oó]rio|implementa|refatora|arquitetura de software|arquitetura de sistemas|arquitetura de aplica[cç][oõ]es|aplica[cç][aã]o multimodelo|multimodelo|multi-?modelo|roteamento inteligente|roteador|fallback autom[aá]tico|chamada de ferramentas|tool calling|agente de software|estrutur\w* uma aplica[cç][aã]o)\b/],
    ["research", /\b(pesquis|fontes|refer[eê]ncias|cita[cç][oõ]es|artigo|acad[eê]mic|estudo|evid[eê]ncia|atualizado|not[ií]cia)\b/],
    ["reasoning", /\b(compare|comparar|avalie|analise|analisar|por qu[eê]|explique|demonstre|prove|estrat[eé]gia|planejamento)\b/],
    ["creative", /\b(escreva|redija|crie|poema|hist[oó]ria|roteiro|ideias|legenda|carta)\b/],
    ["translation", /\b(traduza|tradu[cç][aã]o|translate|traducir|traduire)\b/],
  ];
  for (const [type, pattern] of rules) if (pattern.test(q)) return type;
  return "general";
}

function estimateComplexity(query) {
  const text = String(query || "");
  const numbered = [...text.matchAll(/(?:^|\n)\s*\d{1,2}[.)]\s+/g)].length;
  let score = 0;
  if (text.length > 500) score++;
  if (text.length > 1800) score++;
  if (text.length > 5000) score++;
  if (numbered >= 5) score++;
  if (numbered >= 10) score++;
  if (/[\x60{};]|function\s+\w+|class\s+\w+|SELECT\s+/i.test(text)) score++;
  if (/fontes|refer[eê]ncias|cita[cç][oõ]es|pesquise|atualizado|artigo/i.test(text)) score++;
  if (/passo a passo|em profundidade|exaustiv|detalhad|completo|na íntegra/i.test(text)) score++;
  // Sinais semânticos leves para pedidos curtos de arquitetura: comprimento isolado
  // não deve confundir uma especificação técnica com uma pergunta trivial.
  if (/arquitetura|estrutur\w*|desenhe|projete|sistema distribu[ií]do|aplica[cç][aã]o/i.test(text)) score += 2;
  const componentesTecnicos = [
    /multimodelo|multi-?modelo|m[uú]ltiplos modelos/i,
    /roteamento|roteador|sele[cç][aã]o de modelos/i,
    /ferramentas|tool calling|fun[cç][oõ]es/i,
    /fallback|retentativa|failover/i,
    /observabilidade|telemetria|lat[eê]ncia|custo/i,
  ].filter(pattern => pattern.test(text)).length;
  if (componentesTecnicos >= 2) score++;
  if (componentesTecnicos >= 4) score++;
  return clamp(score, 0, 8);
}

function getCandidates(task, complexity, available) {
  const ids = available.map(item => item.model_id);
  const preferred = task === "coding"
    ? ["openrouter:amazon/ergo-1.0", "groq:openai/gpt-oss-120b", "gemini:gemini-3.8-flash", "cloudflare:cloudflare-gptoss20b", "groq:openai/gpt-oss-20b"]
    : task === "research"
      ? ["gemini:gemini-3.8-flash", "groq:openai/gpt-oss-120b", "openrouter:openrouter/free", "cloudflare:cloudflare-glm47"]
      : task === "reasoning"
        ? ["groq:openai/gpt-oss-120b", "gemini:gemini-3.8-flash", "cloudflare:cloudflare-gemma4", "groq:openai/gpt-oss-20b"]
        : task === "creative"
          ? ["gemini:gemini-3.8-flash", "cloudflare:cloudflare-gemma4", "groq:openai/gpt-oss-20b"]
          : task === "translation"
            ? ["cloudflare:cloudflare-gemma4", "gemini:gemini-3.5-flash-lite", "groq:allam-2-7b"]
            : ["cloudflare:cloudflare-glm47", "gemini:gemini-3.5-flash-lite", "groq:openai/gpt-oss-20b"];
  const complexityFloor = complexity >= 5
    ? ["groq:openai/gpt-oss-120b", "gemini:gemini-3.8-flash", "cloudflare:cloudflare-gemma4"]
    : complexity >= 3
      ? ["cloudflare:cloudflare-glm47", "gemini:gemini-3.5-flash-lite", "groq:openai/gpt-oss-20b"]
      : ["cloudflare:cloudflare-granite4", "cloudflare:cloudflare-glm47", "groq:allam-2-7b"];
  return [...new Set([...preferred, ...complexityFloor, ...ids])].filter(id => ids.includes(id));
}

async function readQuality(db, task, candidates) {
  if (!db || !candidates.length) return [];
  const placeholders = candidates.map(() => "?").join(",");
  const rows = await db.prepare(`
    SELECT model_id, positive_count, negative_count, correction_count
    FROM alfred_model_quality
    WHERE task_type = ? AND model_id IN (${placeholders})
  `).bind(task, ...candidates).all();
  return rows.results || [];
}

async function readUserFeedback(db, userId, task, candidates) {
  if (!db || !userId || !candidates.length) return [];
  const placeholders = candidates.map(() => "?").join(",");
  const rows = await db.prepare(`
    SELECT model,
      SUM(CASE WHEN rating='like' THEN 1 ELSE 0 END) AS positive_count,
      SUM(CASE WHEN rating='dislike' THEN 1 ELSE 0 END) AS negative_count,
      SUM(CASE WHEN rating='correction' THEN 1 ELSE 0 END) AS correction_count
    FROM alfred_feedback
    WHERE user_id=? AND context_label=? AND model IN (${placeholders})
      AND created_at >= datetime('now', '-90 days')
    GROUP BY model
  `).bind(userId, task, ...candidates).all();
  return rows.results || [];
}

async function readHealth(db, task, candidates) {
  if (!db || !candidates.length) return [];
  const placeholders = candidates.map(() => "?").join(",");
  const rows = await db.prepare(`
    SELECT provider || ':' || model_id AS model_id, COUNT(*) AS samples,
      AVG(latency_ms) AS avg_latency_ms,
      SUM(CASE WHEN success = 1 THEN 1 ELSE 0 END) AS successes,
      AVG(quality_score) AS avg_quality
    FROM alfred_learning_traces
    WHERE task_type = ?
      AND (provider || ':' || model_id) IN (${placeholders})
      AND created_at >= datetime('now', '-30 days')
    GROUP BY provider, model_id
  `).bind(task, ...candidates).all();
  return rows.results || [];
}

export async function recommendModel({ db, query, availableModels = [], userId = null }) {
  const normalized = String(query || "").trim().slice(0, MAX_QUERY_CHARS);
  const task = classifyTask(normalized);
  const complexity = estimateComplexity(normalized);
  const candidates = getCandidates(task, complexity, availableModels);
  if (!candidates.length) {
    return {
      version: VERSION, task, complexity, recommended: null, candidates: [],
      reason: "Nenhum modelo configurado está disponível neste ambiente.",
    };
  }
  const [health, feedback, personalFeedback] = await Promise.all([
    readHealth(db, task, candidates).catch(() => []),
    readQuality(db, task, candidates).catch(() => []),
    readUserFeedback(db, userId, task, candidates).catch(() => []),
  ]);
  const totalHealthSamples = health.reduce((sum,row)=>sum+Number(row.samples||0),0);
  const byId = new Map(health.map(row => [row.model_id, row]));
  const qualityById = new Map(feedback.map(row => [row.model_id, row]));
  const personalById = new Map(personalFeedback.map(row => [row.model, row]));
  const ranked = candidates.map((id, index) => {
    const row = byId.get(id);
    const samples = Number(row?.samples || 0);
    const successRate = samples ? Number(row.successes || 0) / samples : 0.92;
    const quality = row?.avg_quality == null ? 0.75 : Number(row.avg_quality) / 5;
    const latency = row?.avg_latency_ms == null ? 8000 : Number(row.avg_latency_ms);
    const q = qualityById.get(id);
    const positive = Number(q?.positive_count || 0), negative = Number(q?.negative_count || 0), corrections = Number(q?.correction_count || 0);
    const observations = positive + negative + corrections;
    const personal = personalById.get(id);
    const personalPositive = Number(personal?.positive_count || 0);
    const personalNegative = Number(personal?.negative_count || 0);
    const personalCorrections = Number(personal?.correction_count || 0);
    const personalObservations = personalPositive + personalNegative + personalCorrections;
    // Bayesian smoothing: neither one aggregate rating nor one user's isolated
    // feedback can dominate routing. Personal signal is bounded and needs 5 samples.
    const feedbackSignal = observations >= 5
      ? clamp((positive - negative - corrections * 0.65) / (observations + 4), -1, 1) * 0.12
      : 0;
    const personalSignal = personalObservations >= 5
      ? clamp((personalPositive - personalNegative - personalCorrections * 0.65) / (personalObservations + 4), -1, 1) * 0.06
      : 0;
    const explorationBonus = samples ? Math.sqrt(2 * Math.log(totalHealthSamples + 1) / samples) * 0.035 : 0.07;
    const score = successRate * 0.42 + quality * 0.32 +
      (1 - clamp(latency / 60000, 0, 1)) * 0.14 +
      (samples >= MIN_SAMPLES ? 0.25 : 0) + feedbackSignal + personalSignal + explorationBonus - index * 0.012;
    return { model_id:id, score:Number(score.toFixed(4)), samples,
      success_rate:Number(successRate.toFixed(3)), avg_latency_ms:Math.round(latency),
      feedback_observations:observations, feedback_signal:Number(feedbackSignal.toFixed(4)),
      personal_feedback_observations:personalObservations, personal_feedback_signal:Number(personalSignal.toFixed(4)), exploration_bonus:Number(explorationBonus.toFixed(4)) };
  }).sort((a,b)=>b.score-a.score);
  return {
    version:VERSION, task, complexity, recommended:ranked[0]?.model_id || null,
    candidates:ranked.slice(0,5),
    reason:ranked[0]?.samples >= MIN_SAMPLES
      ? "Afinidade com a tarefa combinada ao histórico da mesma classe de tarefa."
      : "Recomendação heurística inicial; histórico ainda insuficiente.",
  };
}

export async function recordTrace(db, trace = {}) {
  if (!db) return false;
  const types = new Set(["general","coding","research","reasoning","creative","translation"]);
  const task = types.has(trace.task_type) ? trace.task_type : "general";
  const provider = String(trace.provider || "").slice(0,40);
  const rawModel = String(trace.model_id || "").slice(0,160);
  const model = rawModel.startsWith(provider + ":") ? rawModel.slice(provider.length + 1) : rawModel;
  const latency = clamp(trace.latency_ms,0,600000);
  const quality = trace.quality_score == null ? null : clamp(trace.quality_score,1,5);
  const success = trace.success === false ? 0 : 1;
  if (!model || !provider) return false;
  await db.prepare(`
    INSERT INTO alfred_learning_traces
      (provider, model_id, task_type, latency_ms, success, quality_score, created_at)
    VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
  `).bind(provider,model,task,latency,success,quality).run();
  return true;
}

export function summarizeTraceInput(query) {
  const text = String(query || "").slice(0,MAX_QUERY_CHARS);
  return { task_type:classifyTask(text), complexity:estimateComplexity(text) };
}
