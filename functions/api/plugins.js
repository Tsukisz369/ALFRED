export async function onRequestGet({ request }) {
  const search = String(new URL(request.url).searchParams.get("search") || "").trim();
  if (search && [...search].length < 3) return Response.json({ error: "A busca precisa ter ao menos 3 caracteres." }, { status: 400 });
  if (search.length > 80) return Response.json({ error: "Busca muito longa." }, { status: 400 });
  const cursor = String(new URL(request.url).searchParams.get("cursor") || "").trim();
  if (cursor.length > 512) return Response.json({ error: "Cursor de paginação inválido." }, { status: 400 });
  const endpoint = new URL("https://registry.modelcontextprotocol.io/v0.1/servers");
  endpoint.searchParams.set("version", "latest");
  endpoint.searchParams.set("limit", "50");
  if (search) endpoint.searchParams.set("search", search);
  if (cursor) endpoint.searchParams.set("cursor", cursor);
  try {
    const response = await fetch(endpoint, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(12000) });
    if (!response.ok) return Response.json({ error: "MCP Registry respondeu com HTTP " + response.status + "." }, { status: 502 });
    const payload = await response.json();
    const records = Array.isArray(payload.servers) ? payload.servers : Array.isArray(payload) ? payload : [];
    const servers = records.filter(item => {
      const state = item?._meta?.["io.modelcontextprotocol.registry/official"]?.status;
      return !state || state === "active";
    }).map(item => ({ server: item.server || item, meta: item._meta || {} }));
    return Response.json({ servers, nextCursor: payload.metadata?.nextCursor || null, source: "MCP Registry" }, {
      headers: { "Cache-Control": "public, max-age=60, s-maxage=300" },
    });
  } catch (error) {
    return Response.json({ error: "Não foi possível consultar o MCP Registry: " + String(error?.message || error).slice(0, 180) }, { status: 502 });
  }
}