import { json, sameOrigin, getUser, rateLimit } from "../_auth.js";
import { validateStateToken } from "../_state-guard.js";

const REDIRECT = "https://alfred.kimpierre.com.br/api/gmail/callback";
const SCOPES = ["https://www.googleapis.com/auth/gmail.readonly", "https://www.googleapis.com/auth/gmail.compose"];
function keyBytes(hex) { if (!/^[a-f0-9]{64}$/i.test(hex || "")) throw new Error("GMAIL_TOKEN_ENCRYPTION_KEY precisa ter 64 caracteres hexadecimais."); return new Uint8Array((hex.match(/.{2}/g) || []).map(x => parseInt(x, 16))); }
function b64(bytes) { let s = ""; for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b); return btoa(s); }
function unb64(value) { const s = atob(value); return Uint8Array.from(s, c => c.charCodeAt(0)); }
async function seal(value, env) { const key = await crypto.subtle.importKey("raw", keyBytes(env.GMAIL_TOKEN_ENCRYPTION_KEY), { name: "AES-GCM" }, false, ["encrypt"]); const iv = crypto.getRandomValues(new Uint8Array(12)); const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(JSON.stringify(value))); return { cipher: b64(cipher), iv: b64(iv) }; }
async function unseal(row, env) { const key = await crypto.subtle.importKey("raw", keyBytes(env.GMAIL_TOKEN_ENCRYPTION_KEY), { name: "AES-GCM" }, false, ["decrypt"]); const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(row.iv) }, key, unb64(row.encrypted_tokens)); return JSON.parse(new TextDecoder().decode(plain)); }
function config(env) { const missing = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GMAIL_TOKEN_ENCRYPTION_KEY"].filter(k => !env[k]); return { configured: missing.length === 0, missing }; }
async function tokensFor(user, env) {
  const row = await env.DB.prepare("SELECT * FROM gmail_connections WHERE user_id=?").bind(user.id).first();
  if (!row) return null;
  let tokens = await unseal(row, env);
  if (Date.now() < Date.parse(row.expires_at) - 60000) return tokens;
  if (!tokens.refresh_token) throw new Error("A autorização Gmail expirou. Reconecte a conta.");
  const form = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, refresh_token: tokens.refresh_token, grant_type: "refresh_token" });
  const response = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: form, signal: AbortSignal.timeout(12000) });
  const fresh = await response.json();
  if (!response.ok) throw new Error(fresh.error_description || fresh.error || "Falha ao renovar o token Gmail.");
  tokens = { ...tokens, ...fresh, refresh_token: tokens.refresh_token };
  const encrypted = await seal(tokens, env);
  const expires = new Date(Date.now() + (Number(tokens.expires_in) || 3600) * 1000).toISOString();
  await env.DB.prepare("UPDATE gmail_connections SET encrypted_tokens=?,iv=?,expires_at=?,updated_at=? WHERE user_id=?").bind(encrypted.cipher, encrypted.iv, expires, new Date().toISOString(), user.id).run();
  return tokens;
}
async function gmail(url, accessToken, options = {}) {
  const response = await fetch(url, { ...options, headers: { Authorization: "Bearer " + accessToken, ...(options.headers || {}) }, signal: AbortSignal.timeout(15000) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || "Gmail API respondeu HTTP " + response.status);
  return data;
}
function decodeHeader(headers, name) { return headers?.find(x => String(x.name).toLowerCase() === name.toLowerCase())?.value || ""; }

export async function onRequestGet({ request, env }) {
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, "gmail-read:" + user.id, 30, 60);
  if (!rate.ok) return json({ error: "Limite de consultas Gmail atingido." }, 429, rate.headers);
  const cfg = config(env);
  if (!cfg.configured) return json({ ...cfg, connected: false, status: "not_configured" });
  const url = new URL(request.url), action = url.searchParams.get("action") || "status";
  if (action === "connect") {
    const state = b64(crypto.getRandomValues(new Uint8Array(32))).replace(/[+/=]/g, "");
    await env.DB.prepare("INSERT INTO gmail_oauth_states(state,user_id,expires_at) VALUES(?,?,?)").bind(state, user.id, new Date(Date.now() + 600000).toISOString()).run();
    const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    auth.searchParams.set("client_id", env.GOOGLE_CLIENT_ID); auth.searchParams.set("redirect_uri", REDIRECT);
    auth.searchParams.set("response_type", "code"); auth.searchParams.set("scope", SCOPES.join(" "));
    auth.searchParams.set("access_type", "offline"); auth.searchParams.set("prompt", "consent"); auth.searchParams.set("include_granted_scopes", "true"); auth.searchParams.set("state", state);
    return Response.redirect(auth.toString(), 302);
  }
  const row = await env.DB.prepare("SELECT user_id FROM gmail_connections WHERE user_id=?").bind(user.id).first();
  if (action === "status") return json({ configured: true, connected: Boolean(row), status: row ? "connected" : "not_connected", scopes: SCOPES });
  if (!row) return json({ error: "Gmail não conectado." }, 409);
  try {
    const tokens = await tokensFor(user, env);
    if (action === "search") {
      const q = String(url.searchParams.get("q") || "").trim().slice(0, 300);
      if (q.length < 2) return json({ error: "A busca Gmail precisa ter ao menos dois caracteres." }, 400);
      const listed = await gmail("https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=10&q=" + encodeURIComponent(q), tokens.access_token);
      const messages = await Promise.all((listed.messages || []).slice(0, 10).map(async item => {
        const msg = await gmail("https://gmail.googleapis.com/gmail/v1/users/me/messages/" + encodeURIComponent(item.id) + "?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date", tokens.access_token);
        return { id: msg.id, threadId: msg.threadId, snippet: String(msg.snippet || "").slice(0, 500), subject: decodeHeader(msg.payload?.headers, "Subject"), from: decodeHeader(msg.payload?.headers, "From"), date: decodeHeader(msg.payload?.headers, "Date") };
      }));
      return json({ messages, nextPageToken: listed.nextPageToken || null });
    }
    if (action === "message") {
      const id = String(url.searchParams.get("id") || "").trim();
      if (!/^[A-Za-z0-9_-]{5,200}$/.test(id)) return json({ error: "ID de mensagem inválido." }, 400);
      const msg = await gmail("https://gmail.googleapis.com/gmail/v1/users/me/messages/" + encodeURIComponent(id) + "?format=full", tokens.access_token);
      const headers = msg.payload?.headers || [];
      return json({ message: { id: msg.id, threadId: msg.threadId, snippet: String(msg.snippet || "").slice(0, 1000), subject: decodeHeader(headers, "Subject"), from: decodeHeader(headers, "From"), to: decodeHeader(headers, "To"), date: decodeHeader(headers, "Date"), mimeType: msg.payload?.mimeType || null } });
    }
    return json({ error: "Ação Gmail desconhecida." }, 400);
  } catch (error) { return json({ error: "Falha na integração Gmail.", detail: String(error.message || error).slice(0, 240) }, 502); }
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "Origem não permitida." }, 403);
  const user = await getUser(request, env);
  if (!user) return json({ error: "Não autenticado." }, 401);
  const rate = await rateLimit(request, env, "gmail-draft:" + user.id, 10, 3600);
  if (!rate.ok) return json({ error: "Limite de rascunhos Gmail atingido." }, 429, rate.headers);
  if (!config(env).configured) return json({ error: "Conector Gmail não configurado." }, 503);
  let body; try { body = await request.json(); } catch { return json({ error: "JSON inválido." }, 400); }
  const to = String(body.to || "").trim().slice(0, 320), subject = String(body.subject || "").trim().slice(0, 300), text = String(body.text || "").slice(0, 20000);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) || !subject || !text) return json({ error: "Destinatário, assunto e conteúdo são obrigatórios." }, 400);
  if (body.stateToken && !await validateStateToken({ token: body.stateToken, state: { to, subject, text }, scope: "gmail:create_draft", userId: user.id })) return json({ error: "O conteúdo do rascunho mudou após a confirmação. Gere um novo token e confirme novamente.", code: "stale_state" }, 409);
  try {
    const tokens = await tokensFor(user, env); if (!tokens) return json({ error: "Gmail não conectado." }, 409);
    const raw = "To: " + to + "\r\nSubject: " + subject.replace(/[\r\n]/g, " ") + "\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n" + text;
    const bytes = new TextEncoder().encode(raw);
    let binary = ""; for (const byte of bytes) binary += String.fromCharCode(byte);
    const encoded = btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
    const result = await gmail("https://gmail.googleapis.com/gmail/v1/users/me/drafts", tokens.access_token, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: { raw: encoded } }) });
    return json({ ok: true, draftId: result.id, messageId: result.message?.id });
  } catch (error) { return json({ error: "Não foi possível salvar o rascunho Gmail.", detail: String(error.message || error).slice(0, 240) }, 502); }
}
