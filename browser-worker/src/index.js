const MAX_URL_LENGTH = 2048;
const MAX_TEXT_LENGTH = 50000;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function validatePublicHttpsUrl(value) {
  if (typeof value !== "string" || value.length > MAX_URL_LENGTH) return null;

  let url;
  try { url = new URL(value); } catch { return null; }

  if (url.protocol !== "https:" || url.username || url.password) return null;

  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host.includes(".") || host === "localhost" ||
      host.endsWith(".localhost") || host.endsWith(".local") ||
      host.endsWith(".internal") || host.endsWith(".test") ||
      /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(":")) {
    return null;
  }

  return url.toString();
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/extract") return new Response("Not found", { status: 404 });
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });

    let body;
    try { body = await request.json(); } catch { return json({ error: "JSON inválido." }, 400); }

    const target = validatePublicHttpsUrl(body?.url);
    if (!target) return json({ error: "Informe uma URL HTTPS pública válida." }, 400);

    try {
      // Browser Run executes the browser remotely; no browser files or page data are persisted.
      const response = await env.BROWSER.quickAction("markdown", { url: target });
      if (!response.ok) {
        const detail = (await response.text()).slice(0, 1500);
        return json({ error: detail || `Browser Run HTTP ${response.status}` }, 502);
      }

      const payload = await response.json().catch(() => null);
      if (!payload || payload.success === false) {
        return json({ error: payload?.errors?.[0]?.message || "Browser Run não conseguiu extrair a página." }, 502);
      }
      const markdown = String(payload.result || payload.markdown || "").slice(0, MAX_TEXT_LENGTH);
      if (!markdown.trim()) return json({ error: "A página não retornou conteúdo legível." }, 502);

      return json({ url: target, markdown, truncated: markdown.length >= MAX_TEXT_LENGTH });
    } catch (error) {
      return json({ error: error?.message || "Falha ao acessar Browser Run." }, 502);
    }
  },
};
