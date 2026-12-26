import { json, getUser, rateLimit, sameOrigin } from "../_auth.js";

export async function onRequestPost(context) {
  const { request, env } = context;

  if (!sameOrigin(request)) return json({ error: "Origem não autorizada." }, 403);

  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);

  const rate = await rateLimit(request, env, `browser:${user.id}`, 5, 60);
  if (!rate.ok) return json({ error: "Limite de navegação atingido. Aguarde um minuto." }, 429, rate.headers);

  if (!env.ALFRED_BROWSER) {
    return json({ error: "O navegador ainda não foi conectado. Configure o Service Binding ALFRED_BROWSER na Cloudflare." }, 503);
  }

  let body;
  try { body = await request.json(); } catch { return json({ error: "JSON inválido." }, 400); }
  if (typeof body?.url !== "string" || body.url.length > 2048) {
    return json({ error: "Informe uma URL HTTPS pública válida." }, 400);
  }

  try {
    const response = await env.ALFRED_BROWSER.fetch("https://alfred-browser/extract", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: body.url }),
      signal: AbortSignal.timeout(55000),
    });
    const data = await response.json().catch(() => ({}));
    return json(data, response.status);
  } catch (error) {
    return json({ error: error?.message || "Não foi possível acessar o navegador." }, 502);
  }
}

export async function onRequestOptions() {
  return new Response(null, { status: 204 });
}
