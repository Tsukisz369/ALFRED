import { json, sameOrigin, getUser } from "../../_auth.js";
export async function onRequestDelete({ request, env, params }) {
  if (!sameOrigin(request)) return json({ error: "Origem não permitida." }, 403);
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  await env.DB.prepare("DELETE FROM conversations WHERE id = ? AND user_id = ?").bind(params.id, user.id).run();
  return json({ ok: true });
}
