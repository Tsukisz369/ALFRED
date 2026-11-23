import { json, getUser } from "../../_auth.js";

const READ_LIMIT_BYTES = 100 * 1024;
const READ_LIMIT_CHARS = 24000;
const READABLE_MIMES = new Set(["application/json", "application/xml", "application/javascript", "application/x-javascript", "application/yaml", "application/x-yaml"]);

function isReadableMime(mime) {
  const value = String(mime || "").toLowerCase();
  return value.startsWith("text/") || READABLE_MIMES.has(value);
}

export async function onRequestGet({ request, env, params }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  if (!env.FILES) return json({ error: "Armazenamento R2 ainda não configurado." }, 503);

  const row = await env.DB.prepare(
    "SELECT name,mime,size,storage_key FROM user_files WHERE id=? AND user_id=?"
  ).bind(params.id, user.id).first();
  if (!row) return json({ error: "Arquivo não encontrado." }, 404);

  const object = await env.FILES.get(row.storage_key);
  if (!object) return json({ error: "Arquivo não encontrado no armazenamento." }, 404);

  const action = new URL(request.url).searchParams.get("action");
  if (action === "read") {
    if (!isReadableMime(row.mime)) {
      return json({ error: "Este tipo de arquivo não pode ser lido diretamente pelo Alfred. Arquivos de texto, CSV, JSON e XML são compatíveis." }, 415);
    }
    if (Number(row.size || 0) > READ_LIMIT_BYTES) {
      return json({ error: "O arquivo excede o limite de 100 KB para leitura direta pelo Alfred." }, 413);
    }

    const bytes = await object.arrayBuffer();
    if (bytes.byteLength > READ_LIMIT_BYTES) {
      return json({ error: "O conteúdo excede o limite de 100 KB para leitura direta pelo Alfred." }, 413);
    }
    const content = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    if (content.slice(0, 2000).includes(String.fromCharCode(0))) {
      return json({ error: "O arquivo parece conter dados binários e não pode ser enviado como texto ao chat." }, 415);
    }
    return json({
      file: {
        id: params.id,
        name: row.name,
        mimeType: row.mime,
        content: content.slice(0, READ_LIMIT_CHARS),
        truncated: content.length > READ_LIMIT_CHARS
      }
    });
  }

  const headers = new Headers();
  headers.set("Content-Type", row.mime || "application/octet-stream");
  headers.set("Content-Length", String(row.size));
  headers.set("Content-Disposition", "attachment; filename*=UTF-8''" + encodeURIComponent(row.name));
  headers.set("Cache-Control", "private, no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(object.body, { headers });
}
