import { json, getUser } from "../../_auth.js";

const REDIRECT_URI = "https://alfred.kimpierre.com.br/api/drive/callback";

function keyBytes(hex) {
  if (!/^[a-f0-9]{64}$/i.test(hex || "")) throw new Error("DRIVE_TOKEN_ENCRYPTION_KEY inválida.");
  return new Uint8Array((hex.match(/.{2}/g) || []).map(x => parseInt(x, 16)));
}

function b64(bytes) {
  let value = "";
  for (const byte of new Uint8Array(bytes)) value += String.fromCharCode(byte);
  return btoa(value);
}

async function seal(value, env) {
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes(env.DRIVE_TOKEN_ENCRYPTION_KEY),
    { name: "AES-GCM" },
    false,
    ["encrypt"]
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(JSON.stringify(value))
  );
  return { cipher: b64(data), iv: b64(iv) };
}

async function driveFetch(url, token, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { Authorization: "Bearer " + token, ...(options.headers || {}) },
    signal: AbortSignal.timeout(20000)
  });
  let data = {};
  try { data = await response.json(); } catch {}
  if (!response.ok) throw new Error(data.error?.message || "Falha na API Google Drive (HTTP " + response.status + ").");
  return data;
}

async function findOrCreateFolder(accessToken) {
  const params = new URLSearchParams({
    q: "name = 'Alfred Biblioteca' and mimeType = 'application/vnd.google-apps.folder' and trashed = false",
    pageSize: "1",
    fields: "files(id,name)"
  });
  const found = await driveFetch(
    "https://www.googleapis.com/drive/v3/files?" + params.toString(),
    accessToken
  );
  if (found.files?.[0]?.id) return found.files[0];

  return driveFetch(
    "https://www.googleapis.com/drive/v3/files?fields=id,name",
    accessToken,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Alfred Biblioteca",
        mimeType: "application/vnd.google-apps.folder"
      })
    }
  );
}

export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return Response.redirect("https://alfred.kimpierre.com.br/?drive=login", 302);

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  if (url.searchParams.get("error")) {
    return Response.redirect("https://alfred.kimpierre.com.br/biblioteca.html?drive=denied", 302);
  }
  if (!code || !state) return json({ error: "Retorno OAuth incompleto." }, 400);

  try {
    const row = await env.DB.prepare(
      "SELECT user_id FROM drive_oauth_states WHERE state=? AND expires_at>?"
    ).bind(state, new Date().toISOString()).first();
    if (!row || row.user_id !== user.id) return json({ error: "Estado OAuth inválido ou expirado." }, 403);

    await env.DB.prepare("DELETE FROM drive_oauth_states WHERE state=?").bind(state).run();

    const form = new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: REDIRECT_URI,
      grant_type: "authorization_code"
    });
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
      signal: AbortSignal.timeout(20000)
    });
    const tokens = await tokenResponse.json();
    if (!tokenResponse.ok) {
      throw new Error(tokens.error_description || tokens.error || "Falha na autorização Google.");
    }
    if (!tokens.refresh_token) {
      throw new Error("Google não retornou refresh token. Revogue o acesso do Alfred na conta Google e tente conectar novamente.");
    }

    const folder = await findOrCreateFolder(tokens.access_token);
    const sealed = await seal(tokens, env);
    const expiry = new Date(Date.now() + (Number(tokens.expires_in) || 3600) * 1000).toISOString();

    await env.DB.prepare(
      "INSERT INTO drive_connections(user_id,folder_id,encrypted_tokens,iv,expires_at,updated_at) VALUES(?,?,?,?,?,?) " +
      "ON CONFLICT(user_id) DO UPDATE SET folder_id=excluded.folder_id,encrypted_tokens=excluded.encrypted_tokens,iv=excluded.iv,expires_at=excluded.expires_at,updated_at=excluded.updated_at"
    ).bind(
      user.id,
      folder.id,
      sealed.cipher,
      sealed.iv,
      expiry,
      new Date().toISOString()
    ).run();

    return Response.redirect("https://alfred.kimpierre.com.br/biblioteca.html?drive=connected", 302);
  } catch (error) {
    return new Response("Falha ao conectar o Google Drive: " + error.message, {
      status: 502,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
    });
  }
}
