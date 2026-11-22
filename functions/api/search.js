import { json, getUser, rateLimit } from "../_auth.js";
import { searchWeb } from "../_web-search.js";

export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, "search:" + user.id, 20, 60);
  if (!rate.ok) return json({ error: "Limite de 20 buscas por minuto atingido. Aguarde um pouco." }, 429);
  const query = new URL(request.url).searchParams.get("q") || "";
  const result = await searchWeb(query);
  return json(result, 200, { "Cache-Control": "no-store" });
}

export async function onRequestOptions() { return new Response(null, { status: 204 }); }
