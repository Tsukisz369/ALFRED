import { json, getUser, sameOrigin } from "../../_auth.js";

export async function onRequestGet({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "Origem não autorizada." }, 403);
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  if (!env.DB) return json({ briefing: null, available: false });
  try {
    const row = await env.DB.prepare(
      "SELECT briefing_json,generated_at FROM proactive_briefings WHERE user_id=? ORDER BY generated_at DESC LIMIT 1"
    ).bind(user.id).first();
    if (!row) return json({ briefing: null, available: true });
    let briefing;
    try { briefing = JSON.parse(row.briefing_json); } catch { briefing = null; }
    return json({ briefing, generatedAt: row.generated_at, available: true });
  } catch (error) {
    return json({ briefing: null, available: false, reason: "not_initialized" });
  }
}
