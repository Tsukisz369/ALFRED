import { json, sameOrigin, revokeSession, sessionCookie } from "../../_auth.js";
export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "Origem não permitida." }, 403);
  await revokeSession(request, env);
  return json({ ok: true }, 200, { "Set-Cookie": sessionCookie("", true) });
}
