/**
 * OpenJarvis-inspired learning primitives for Alfred.
 *
 * Cloudflare Pages/Workers adaptation: no Python runtime dependency.
 * Stores privacy-preserving execution traces and exposes a deterministic,
 * feedback-driven model recommender. It never changes provider quotas or
 * silently routes traffic; chat integration is opt-in via AUTO_LEARNING_ROUTER.
 */

const VERSION = "1.0.0";
const MAX_QUERY_CHARS = 12000;
const MIN_SAMPLES = 3;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, Number(value) || 0));
}

function classifyTask(query) {
  const q = String(query || "").toLowerCase();
  const tests = [
    ["coding", /\b(c[oó]digo|programa|debug|bug|typescript|javascript|python|api|worker|sql|regex|reposit[oó]rio|implementa|refatora)\b/],
    ["research", /\b(pesquis|fontes|refer[eê]ncias|cita[cç][oõ]es|artigo|acad[eê]mic|estudo|evid[eê]ncia|atualizado|not[ií]cia)\b/],
    ["reasoning", /\b(compare|comparar|avalie|analise|analisar|por qu[eê]|explique|demonstre|prove|estrat[eé]gia|planejamento)\b/],
    ["creative", /\b(escreva|redija|crie|poema|hist[oó]ria|roteiro|ideias|legenda|carta)\b/],
    ["translation", /\b(traduza|tradu[cç][aã]o|translate|traducir|traduire)\b/],
  ];
  for (const [kind, pattern] of tests) if (pattern.test(q)) return kind;
  return "general";
}

function estimateComplexity(query) {
  const text = String(query || "");
  const chars = text.length;
  const numbered = [...text.matchAll(/(?:^|\n)\s*\d{1,2}[.)]\s+/g)].length;
  const code = /[`{};]|function\s+\w+|class\s+\w+|SELECT\s+/i.test(text);
  const research = /fontes|refer[eê]ncias|cita[cç][oõ]es|pesquise|atualizado|artigo/i.test(text);
  let score = 0;
  if (chars > 500) score += 1;
  if (chars > 1800) score += 1;
  if (chars > 5000) score += 1;
  if (numbered >= 5) score += 1;
  if (numbered >= 10) score += 1;
  if (code) score += 1;
  if (research) score += 1;
  if (/passo a passo|em profundidade|exaustiv|detalhad|completo|na íntegra/i.test(text)) score += 1;
  return clamp(score, 0, 8);
}

function safeJson(value, fallback) {
  try { return JSON.parse(value); } catch { return fallback; }
}

function getCandidates(task, complexity, available) {
  const ids = available.map(item => item.model_id);
  const preferred = task === "coding"
    ? ["groq:openai/gpt-oss-120b", "gemini:gemini-3.8-flash", "cloudflare:cloudflare-gptoss20b", "groq:openai/gpt-oss-20b"]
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
  const ordered = [...preferred, ...complexityFloor, ...ids];
  return [...new Set(ordered)].filter(id => ids.includes(id));
}

async function readHealth(db, candidates, task) {
  if (!db || !candidates.length) return [];
  const placeholders = candidates.map(() => "?").join(",");
  const rows = await db.prepare(`
    SELECT model_id,
      COUNT(*) AS samples,
      AVG(latency_ms) AS avg_latency_ms,
      SUM(CASE WHEN success = 1 THEN 1 ELSE 0 END) AS successes,
      AVG(CASE WHEN quality_score IS NOT NULL THEN quality_score END) AS avg_quality,
      SUM(CASE WHEN task_type = ? THEN 1 ELSE 0 END) AS task_samples
    FROM alfred_learning_traces
    WHERE model_id IN (${placeholders})
      AND created_at >= datetime('now', '-30 days')
    GROUP BY model_id
  `).bind(task, ...candidates).all();
  return rows.results || [];
}

export async function recommendModel({ db, query, availableModels = [] }) {
  const normalized = String(query || "").trim().slice(0, MAX_QUERY_CHARS);
  const task = classifyTask(normalized);
  const complexity = estimateComplexity(normalized);
  const candidates = getCandidates(task, complexity, availableModels);
  const health = await readHealth(db, candidates, task).catch(() => []);
  const healthById = new Map(health.map(row => [row.model_id, row]));
  const ranked = candidates.map((id, index) => {
    const row = healthById.get(id);
    const samples = Number(row?.samples || 0);
    const successRate = samples ? Number(row.successes || 0) / samples : 0.92;
    const quality = row?.avg_quality == null ? 0.75 : Number(row.avg_quality) / 5;
    const latency = row?.avg_latency_ms == null ? 8000 : Number(row.avg_latency_ms);
    const empiricalBonus = samples >= MIN_SAMPLES ? 0.25 : 0;
    const taskBonus = Number(row?.task_samples || 0) >= MIN_SAMPLES ? 0.12 : 0;
    const score = (successRate * 0.42) + (quality * 0.32) +
      ((1 - clamp(latency / 60000, 0, 1)) * 0.14) +
      empiricalBonus + taskBonus - (index * 0.012);
    return { model_id: id, score: Number(score.toFixed(4)), samples, success_rate: Number(successRate.toFixed(3)), avg_latency_ms: Math.round(latency) };
  }).sort((a, b) => b.score - a.score);
  return {
    version: VERSION,
    task,
    complexity,
    recommended: ranked[0]?.model_id || null,
    candidates: ranked.slice(0, 5),
    reason: ranked[0]?.samples >= MIN_SAMPLES
      ? "Combina afinidade de tarefa com histórico agregado de sucesso, qualidade e latência."
      : "Recomendação inicial heurística; será calibrada com traces agregados à medida que houver amostras.",
  };
}

export async function recordTrace(db, trace) {
  if (!db) return false;
  const allowed = new Set(["general", "coding", "research", "reasoning", "creative", "translation"]);
  const task = allowed.has(trace.task_type) ? trace.task_type : "general";
  const model = String(trace.model_id || "").slice(0, 160);
  const provider = String(trace.provider || "").slice(0, 40);
  const latency = clamp(trace.latency_ms, 0, 600000);
  const quality = trace.quality_score == null ? null : clamp(trace.quality_score, 1, 5);
  const success = trace.success === false ? 0 : 1;
  const diagnostic = String(trace.error_class || "").slice(0, 80);
  if (!model || !provider) return false;
  await db.prepare(`
    INSERT INTO alfred_learning_traces
      (provider, model_id, task_type, latency_ms, success, quality_score, error_class, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
  `).bind(provider, model, task, latency, success, quality, diagnostic).run();
  return true;
}

export function summarizeTraceInput(query) {
  const text = String(query || "").slice(0, MAX_QUERY_CHARS);
  return { task_type: classifyTask(text), complexity: estimateComplexity(text) };
}
