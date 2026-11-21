import { json, getUser } from "../../_auth.js";
export async function onRequestGet({ request, env }) {
  if (!env.DB) return json({ error: "Banco de dados não configurado." }, 503);
  const user = await getUser(request, env);
  return user ? json({ user }) : json({ user: null }, 401);
}
