import { json, sameOrigin, getUser, rateLimit } from "../_auth.js";

const PROVIDERS = ["gemini", "groq", "openrouter", "cohere", "minimax"];
const LABELS = { gemini: "Gemini", groq: "Groq", openrouter: "OpenRouter", cohere: "Cohere", minimax: "MiniMax" };

async function ensureTables(db) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS self_awareness_audits (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL, report_json TEXT NOT NULL, created_at TEXT NOT NULL
  )`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS self_improvement_proposals (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'proposta', created_at TEXT NOT NULL, updated_at TEXT NOT NULL
  )`).run();
}

async function inspect(env, user) {
  const now = new Date().toISOString();
  const checks = [];
  let database = { status: "indisponível", detail: "Binding DB ausente." };
  try {
    if (!env.DB) throw new Error("Binding DB ausente.");
    await env.DB.prepare("SELECT 1 AS ok").first();
    database = { status: "operacional", detail: "Consulta SELECT 1 executada." };
  } catch (error) { database.detail = error.message; }
  checks.push({ id: "database", label: "Banco D1", ...database });

  const providers = PROVIDERS.map(id => ({
    id, label: LABELS[id],
    status: env[id === "gemini" ? "GEMINI_API_KEY" : id === "groq" ? "GROQ_API_KEY" : id === "openrouter" ? "OPENROUTER_API_KEY" : id === "cohere" ? "COHERE_API_KEY" : "MINIMAX_API_KEY"] ? "chave_configurada" : "sem_chave",
    detail: "A presença da chave não comprova que a API está respondendo; teste real ocorre somente durante uma chamada."
  }));
  checks.push({ id: "workers_ai", label: "Cloudflare Workers AI", status: env.AI ? "binding_presente" : "ausente", detail: env.AI ? "Binding detectado; modelo e cota não foram testados." : "Configure o binding AI no projeto Pages." });
  checks.push({ id: "storage", label: "Armazenamento R2", status: env.FILES ? "binding_presente" : "ausente", detail: env.FILES ? "Binding detectado; leitura e gravação não foram testadas." : "Binding FILES não detectado." });
  checks.push({ id: "python", label: "Worker Python", status: env.ALFRED_PYTHON ? "binding_presente" : "ausente", detail: env.ALFRED_PYTHON ? "Service binding detectado; execução não testada." : "Configure ALFRED_PYTHON." });
  checks.push({ id: "codex", label: "Sandbox Codex", status: env.ALFRED_CODE_SANDBOX ? "binding_presente" : "ausente", detail: env.ALFRED_CODE_SANDBOX ? "Service binding detectado; execução não testada." : "Configure ALFRED_CODE_SANDBOX." });
  checks.push({ id: "browser", label: "Navegador remoto", status: env.ALFRED_BROWSER ? "binding_presente" : "ausente", detail: env.ALFRED_BROWSER ? "Service binding detectado; navegação não testada." : "Configure ALFRED_BROWSER." });
  checks.push({ id: "kv", label: "KV de limites", status: env.ALFRED_KV ? "binding_presente" : "ausente", detail: env.ALFRED_KV ? "Binding detectado." : "Sem KV; alguns contadores podem não persistir." });
  checks.push({ id: "github", label: "Integração GitHub", status: env.GITHUB_TOKEN_ENCRYPTION_KEY ? "chave_configurada" : "incompleta", detail: "A chave de criptografia é apenas um dos requisitos da integração." });
  checks.push({ id: "google_drive", label: "Google Drive", status: env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? "credenciais_presentes" : "incompleto", detail: "Credenciais presentes não significam que o OAuth já foi autorizado." });

  const configured = providers.filter(p => p.status === "chave_configurada").length;
  const readyBindings = checks.filter(c => c.status === "binding_presente" || c.status === "operacional").length;
  return {
    generated_at: now, user: { id: user.id, name: user.name || null },
    identity: {
      name: "Alfred", role: "assistente pessoal de inteligência",
      nature: "software que combina modelos de linguagem, código, ferramentas e dados persistidos",
      subjective_consciousness: false,
      statement: "Não tenho evidência de consciência subjetiva, sentimentos, desejos ou experiências pessoais. Posso manter registros operacionais e avaliar capacidades verificáveis."
    },
    summary: { configured_providers: configured, total_providers: PROVIDERS.length, operational_checks: checks.filter(c => c.status === "operacional").length, detected_bindings: readyBindings },
    database, providers, checks,
    limitations: [
      "Chaves configuradas não provam disponibilidade, saldo, cota ou validade do provedor.",
      "Bindings detectados não provam que a operação remota foi executada com sucesso.",
      "O relatório não inspeciona arquivos arbitrários nem afirma acesso a contas externas.",
      "Memória operacional não é consciência nem treinamento automático dos pesos de um modelo.",
      "Ações locais dependem do agente instalado e de autorização explícita no computador."
    ]
  };
}

export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, `self-awareness:${user.id}`, 20, 60);
  if (!rate.ok) return json({ error: "Muitas consultas. Aguarde um pouco." }, 429);
  try {
    await ensureTables(env.DB);
    const report = await inspect(env, user);
    const id = crypto.randomUUID();
    await env.DB.prepare("INSERT INTO self_awareness_audits (id,user_id,report_json,created_at) VALUES (?,?,?,?)")
      .bind(id, user.id, JSON.stringify(report), report.generated_at).run();
    const proposals = await env.DB.prepare("SELECT id,title,description,status,created_at,updated_at FROM self_improvement_proposals WHERE user_id=? ORDER BY updated_at DESC LIMIT 30").bind(user.id).all();
    const audits = await env.DB.prepare("SELECT id,created_at FROM self_awareness_audits WHERE user_id=? ORDER BY created_at DESC LIMIT 10").bind(user.id).all();
    return json({ report, proposals: proposals.results || [], audits: audits.results || [] });
  } catch (error) {
    return json({ error: "Não foi possível gerar o relatório.", detail: error.message }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "Origem não permitida." }, 403);
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, `self-proposal:${user.id}`, 10, 3600);
  if (!rate.ok) return json({ error: "Limite de propostas atingido. Tente mais tarde." }, 429);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Dados inválidos." }, 400); }
  const title = String(body.title || "").trim().slice(0, 120);
  const description = String(body.description || "").trim().slice(0, 3000);
  if (title.length < 4 || description.length < 15) return json({ error: "Informe um título e uma descrição mais completos." }, 400);
  try {
    await ensureTables(env.DB);
    const id = crypto.randomUUID(), now = new Date().toISOString();
    await env.DB.prepare("INSERT INTO self_improvement_proposals (id,user_id,title,description,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?)")
      .bind(id,user.id,title,description,"proposta",now,now).run();
    return json({ ok: true, proposal: { id,title,description,status:"proposta",created_at:now,updated_at:now } }, 201);
  } catch (error) { return json({ error: "Não foi possível salvar a proposta.", detail: error.message }, 500); }
}

export async function onRequestDelete({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "Origem não permitida." }, 403);
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Dados inválidos." }, 400); }
  const id = String(body.id || "");
  if (!/^[a-f0-9-]{36}$/i.test(id)) return json({ error: "Identificador inválido." }, 400);
  const result = await env.DB.prepare("DELETE FROM self_improvement_proposals WHERE id=? AND user_id=?").bind(id,user.id).run();
  return json({ ok: true, deleted: Number(result.meta?.changes || 0) });
}
