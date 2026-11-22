import { json, getUser, rateLimit, sameOrigin } from "../_auth.js";

const MAX_URL_LENGTH = 2048;
const MAX_MARKDOWN_LENGTH = 50000;

function validarUrlPublica(valor) {
  if (typeof valor !== "string" || valor.length > MAX_URL_LENGTH) return null;

  let url;
  try { url = new URL(valor); } catch { return null; }

  if (url.protocol !== "https:" || url.username || url.password) return null;

  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  const hostNumerico = /^\d+(?:\.\d+){0,3}$/.test(host);
  if (!host.includes(".") || hostNumerico || host.includes(":") ||
      host === "localhost" || host.endsWith(".localhost") ||
      host.endsWith(".local") || host.endsWith(".internal") ||
      host.endsWith(".test")) return null;

  return url.toString();
}

export async function onRequestPost(context) {
  const { request, env } = context;

  if (!sameOrigin(request)) return json({ error: "Origem não autorizada." }, 403);

  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);

  const rate = await rateLimit(request, env, `browser:${user.id}`, 5, 60);
  if (!rate.ok) return json({ error: "Limite de navegação atingido. Aguarde um minuto." }, 429);

  if (!env.BROWSER) {
    return json({ error: "Browser Run ainda não está conectado. Configure o binding BROWSER na Cloudflare e faça um novo deploy." }, 503);
  }

  let body;
  try { body = await request.json(); } catch { return json({ error: "JSON inválido." }, 400); }

  const target = validarUrlPublica(body?.url);
  if (!target) return json({ error: "Informe uma URL HTTPS pública válida. Endereços locais e IPs não são aceitos." }, 400);

  try {
    const response = await env.BROWSER.quickAction("markdown", { url: target });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 1200);
      return json({ error: detail || `Browser Run HTTP ${response.status}` }, 502);
    }

    const payload = await response.json().catch(() => null);
    if (!payload || payload.success === false) {
      return json({ error: payload?.errors?.[0]?.message || "Browser Run não conseguiu extrair a página." }, 502);
    }

    const markdown = String(payload.result || payload.markdown || "").slice(0, MAX_MARKDOWN_LENGTH);
    if (!markdown.trim()) return json({ error: "A página não retornou conteúdo legível." }, 502);

    return json({
      url: target,
      markdown,
      truncated: markdown.length >= MAX_MARKDOWN_LENGTH,
    });
  } catch (error) {
    return json({ error: error?.message || "Falha ao acessar Browser Run." }, 502);
  }
}

export async function onRequestOptions() {
  return new Response(null, { status: 204 });
}
