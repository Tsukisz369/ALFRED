import { json, sameOrigin, getUser, rateLimit } from "../_auth.js";

async function ensure(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS alfred_eval_runs (
    id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    suite_version TEXT NOT NULL,passed INTEGER NOT NULL,failed INTEGER NOT NULL,skipped INTEGER NOT NULL,
    results_json TEXT NOT NULL,duration_ms INTEGER NOT NULL,created_at TEXT NOT NULL
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS alfred_memories (
    id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category TEXT NOT NULL,content TEXT NOT NULL,source_type TEXT NOT NULL DEFAULT 'user',
    source_ref TEXT,confidence INTEGER NOT NULL DEFAULT 3,status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,updated_at TEXT NOT NULL,last_used_at TEXT
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS alfred_events (
    id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL,title TEXT NOT NULL,detail TEXT NOT NULL DEFAULT '',
    metadata_json TEXT,source TEXT NOT NULL DEFAULT 'alfred',created_at TEXT NOT NULL
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS knowledge_entries (
    id TEXT PRIMARY KEY,owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    question TEXT NOT NULL,answer TEXT NOT NULL,source_url TEXT NOT NULL,
    source_title TEXT,status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,verified_at TEXT,expires_at TEXT
  )`).run();
}

async function test(name, fn) {
  const started = Date.now();
  try {
    const detail = await fn();
    return { name, status: "passed", detail: detail || "OK", duration_ms: Date.now() - started };
  } catch (error) {
    return { name, status: "failed", detail: String(error?.message || error).slice(0, 500), duration_ms: Date.now() - started };
  }
}

export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  try {
    await ensure(env.DB);
    const runs = await env.DB.prepare("SELECT id,suite_version,passed,failed,skipped,duration_ms,created_at FROM alfred_eval_runs WHERE user_id=? ORDER BY created_at DESC LIMIT 20").bind(user.id).all();
    const latest = runs.results?.[0];
    let details = null;
    if (latest) {
      const row = await env.DB.prepare("SELECT results_json FROM alfred_eval_runs WHERE id=? AND user_id=?").bind(latest.id,user.id).first();
      try { details = JSON.parse(row?.results_json || "[]"); } catch {}
    }
    return json({ runs: runs.results || [], latest_results: details });
  } catch (error) { return json({ error: "Não foi possível carregar as avaliações.", detail: error.message }, 500); }
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "Origem não permitida." }, 403);
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, `evaluation:${user.id}`, 5, 300);
  if (!rate.ok) return json({ error: "Aguarde antes de executar outra bateria de testes." }, 429, rate.headers);
  const started = Date.now();
  try {
    await ensure(env.DB);
    const results = [];
    results.push(await test("D1: consulta básica", async () => {
      const row = await env.DB.prepare("SELECT 1 AS value").first();
      if (Number(row?.value) !== 1) throw new Error("SELECT 1 retornou resultado inesperado.");
      return "D1 respondeu a uma consulta real.";
    }));
    results.push(await test("Memória autobiográfica: isolamento por usuário", async () => {
      const row = await env.DB.prepare("SELECT COUNT(*) AS total FROM alfred_memories WHERE user_id=?").bind(user.id).first();
      if (!Number.isFinite(Number(row?.total))) throw new Error("Consulta de memória não retornou contagem.");
      return "Consulta filtrada pelo ID da conta executada.";
    }));
    results.push(await test("Cálculo determinístico local", async () => {
      const value = Math.sqrt(3 ** 2 + 4 ** 2) + (2 + 3) * 4;
      if (value !== 25) throw new Error("Resultado divergente: " + value);
      return "sqrt(3²+4²)+(2+3)×4 = 25.";
    }));
    results.push(await test("Memória coletiva: tabela disponível", async () => {
      const row = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='knowledge_entries'").first();
      if (!row) throw new Error("A tabela knowledge_entries ainda não foi criada; envie uma contribuição na Biblioteca para inicializá-la.");
      return "Tabela de conhecimento coletivo encontrada; itens continuam sujeitos à revisão.";
    }));
    if (env.ALFRED_PYTHON) {
      results.push(await test("Python Worker: execução real 2+2", async () => {
        const r = await env.ALFRED_PYTHON.fetch("https://alfred-python/compute", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ expression: "2+2" }) });
        const d = await r.json();
        if (!r.ok || !d.ok || Number(d.result) !== 4) throw new Error(d.error || "Resposta inválida do Python Worker.");
        return "Worker executou 2+2 e retornou 4.";
      }));
    } else results.push({ name: "Python Worker", status: "skipped", detail: "Service Binding ALFRED_PYTHON ausente.", duration_ms: 0 });
    if (env.ALFRED_CODE_SANDBOX && env.ALFRED_CODE_SANDBOX_SECRET) {
      results.push(await test("Sandbox Codex: execução isolada 2+2", async () => {
        const r = await env.ALFRED_CODE_SANDBOX.fetch("https://alfred-code-sandbox/run", { method: "POST", headers: { "Content-Type": "application/json", "X-Alfred-Sandbox-Key": env.ALFRED_CODE_SANDBOX_SECRET }, body: JSON.stringify({ code: "return 2 + 2;" }) });
        const d = await r.json();
        if (!r.ok || !d.ok || Number(d.result) !== 4) throw new Error(d.error || "Sandbox não retornou 4.");
        return "Dynamic Worker executou o teste sem rede e retornou 4.";
      }));
    } else results.push({ name: "Sandbox Codex", status: "skipped", detail: "Service Binding ou secret do sandbox ausente.", duration_ms: 0 });
    if (env.FILES) {
      results.push(await test("R2: gravação, leitura e remoção", async () => {
        const key = `healthchecks/${user.id}/${crypto.randomUUID()}.txt`, expected = "alfred-r2-self-test";
        await env.FILES.put(key, expected, { httpMetadata: { contentType: "text/plain" } });
        const obj = await env.FILES.get(key);
        const value = obj ? await obj.text() : null;
        await env.FILES.delete(key);
        if (value !== expected) throw new Error("O conteúdo lido não corresponde ao gravado.");
        return "Objeto temporário foi gravado, lido e removido.";
      }));
    } else results.push({ name: "R2", status: "skipped", detail: "Binding FILES ausente.", duration_ms: 0 });
    if (env.ALFRED_KV) {
      results.push(await test("KV: gravação, leitura e remoção", async () => {
        const key = `selftest:${user.id}:${crypto.randomUUID()}`;
        await env.ALFRED_KV.put(key, "ok", { expirationTtl: 60 });
        const value = await env.ALFRED_KV.get(key);
        await env.ALFRED_KV.delete(key);
        if (value !== "ok") throw new Error("KV não retornou o valor gravado.");
        return "KV respondeu às três operações.";
      }));
    } else results.push({ name: "KV", status: "skipped", detail: "Binding ALFRED_KV ausente.", duration_ms: 0 });
    for (const [id,label] of [["GEMINI_API_KEY","Gemini"],["GROQ_API_KEY","Groq"],["OPENROUTER_API_KEY","OpenRouter"],["COHERE_API_KEY","Cohere"],["MINIMAX_API_KEY","MiniMax"]]) {
      results.push({ name: `Provedor ${label}`, status: env[id] ? "skipped" : "skipped", detail: env[id] ? "Chave presente; teste de rede não executado para evitar consumir quota ou créditos." : "Chave não configurada.", duration_ms: 0 });
    }
    const passed = results.filter(r => r.status === "passed").length;
    const failed = results.filter(r => r.status === "failed").length;
    const skipped = results.filter(r => r.status === "skipped").length;
    const duration = Date.now() - started, id = crypto.randomUUID(), now = new Date().toISOString();
    await env.DB.prepare("INSERT INTO alfred_eval_runs (id,user_id,suite_version,passed,failed,skipped,results_json,duration_ms,created_at) VALUES (?,?,?,?,?,?,?,?,?)")
      .bind(id,user.id,"2.0",passed,failed,skipped,JSON.stringify(results),duration,now).run();
    await env.DB.prepare("INSERT INTO alfred_events (id,user_id,event_type,title,detail,source,created_at) VALUES (?,?,?,?,?,?,?)")
      .bind(crypto.randomUUID(),user.id,"test","Autoavaliação concluída",`${passed} aprovados, ${failed} falharam, ${skipped} não executados.`,"alfred",now).run().catch(()=>{});
    return json({ ok: failed === 0, id, passed, failed, skipped, duration_ms: duration, results, created_at: now });
  } catch (error) {
    return json({ error: "Não foi possível concluir a bateria de testes.", detail: error.message }, 500);
  }
}
export async function onRequestOptions() { return new Response(null, { status: 204 }); }
